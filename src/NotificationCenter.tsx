import { useEffect, useRef, useState } from "react";
import { relativeTime } from "./dates";
import { localNotifyEnabled, setLocalNotify } from "./localNotify";

type Status = "loading" | "unsupported" | "ios-install" | "not-configured" | "denied" | "off" | "on" | "local";

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function isIosBrowserTab(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
  return ios && !standalone;
}

async function workerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js");
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("Bildirim servisi (service worker) başlatılamadı. Sayfayı yenileyip tekrar deneyin.")), 10_000)),
  ]);
}

function describeError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  if (error.name === "NotAllowedError") return "Bildirim izni verilmedi. Tarayıcı ayarlarından izin verip tekrar deneyin.";
  if (error.name === "InvalidAccessError" || /applicationServerKey/i.test(error.message)) {
    return "Sunucudaki bildirim anahtarı tarayıcı tarafından reddedildi. VAPID_PUBLIC_KEY değerini kontrol edin.";
  }
  if (error.name === "AbortError") return "Tarayıcının bildirim servisine kayıt olunamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.";
  return error.message || fallback;
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") return body.error;
  } catch {
    // Yanıt JSON değilse genel mesaj kullanılır.
  }
  return "İstek tamamlanamadı.";
}

export type InboxItem = {
  id: string;
  title: string;
  body: string;
  taskId: string | null;
  createdAt: string;
  read: boolean;
};

export type Inbox = { items: InboxItem[]; unread: number };

export default function NotificationCenter({ inbox, now, onMarkRead, onOpenTask, onMessage }: {
  inbox: Inbox;
  now: Date;
  onMarkRead: (ids?: string[]) => void;
  onOpenTask: (taskId: string) => void;
  onMessage: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [configError, setConfigError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seenUnread, setSeenUnread] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    async function detect() {
      if (isIosBrowserTab()) return setStatus("ios-install");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setStatus("unsupported");
      const response = await fetch("/api/push/config");
      if (!response.ok) {
        if (active) {
          setConfigError(await readError(response));
          setStatus("not-configured");
        }
        return;
      }
      const config = await response.json() as { publicKey: string };
      if (!active) return;
      setPublicKey(config.publicKey);
      if (Notification.permission === "denied") return setStatus("denied");
      const registration = await workerRegistration();
      const subscription = await registration.pushManager.getSubscription();
      const enabled = Boolean(subscription) && Notification.permission === "granted";
      if (enabled && subscription) {
        const response = await fetch("/api/push/subscriptions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
        if (!response.ok && active) setError(await readError(response));
      }
      if (active) setStatus(enabled ? "on" : localNotifyEnabled() && Notification.permission === "granted" ? "local" : "off");
    }
    detect().catch((detectError) => {
      if (!active) return;
      setError(describeError(detectError, "Bildirim durumu okunamadı."));
      setStatus("off");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function enable() {
    if (!publicKey) return;
    setBusy(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const registration = await workerRegistration();
      const existing = await registration.pushManager.getSubscription();
      if (existing) await existing.unsubscribe();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(publicKey),
      });
      const response = await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      if (!response.ok) {
        await subscription.unsubscribe();
        throw new Error(await readError(response));
      }
      setLocalNotify(false);
      setStatus("on");
      onMessage("Anlık bildirimler bu cihazda açıldı");
    } catch (enableError) {
      if (Notification.permission === "granted") {
        setLocalNotify(true);
        setStatus("local");
      } else {
        setError(describeError(enableError, "Bildirimler açılamadı."));
      }
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setLocalNotify(false);
    try {
      const registration = await workerRegistration();
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscriptions/delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
      onMessage("Bildirimler bu cihazda kapatıldı");
    } catch (disableError) {
      setError(describeError(disableError, "Bildirimler kapatılamadı."));
    } finally {
      setBusy(false);
    }
  }

  function toggleOpen() {
    setOpen((current) => {
      if (!current) setSeenUnread(new Set(inbox.items.filter((item) => !item.read).map((item) => item.id)));
      return !current;
    });
  }

  function openItem(item: InboxItem) {
    if (!item.read) onMarkRead([item.id]);
    if (item.taskId) {
      onOpenTask(item.taskId);
      setOpen(false);
    }
  }

  const deviceLabel = status === "on" ? "Açık" : status === "local" ? "Uygulama açıkken" : "Kapalı";

  return (
    <div className="theme-picker" ref={containerRef}>
      <button
        className="icon-button notification-button"
        aria-label={inbox.unread > 0 ? `Bildirimler, ${inbox.unread} okunmamış` : "Bildirimler"}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={toggleOpen}
      >
        ♡{inbox.unread > 0 && <b className="unread-badge">{inbox.unread > 9 ? "9+" : inbox.unread}</b>}
      </button>
      {open && (
        <div className="theme-panel notification-panel" id="notification-panel" role="dialog" aria-label="Bildirimler">
          <div className="inbox-header">
            <p className="theme-panel-title">Bildirimler</p>
            {inbox.unread > 0 && <button className="link-button" onClick={() => onMarkRead()}>Tümünü okundu say</button>}
          </div>

          {inbox.items.length === 0
            ? <p className="panel-text inbox-empty">Henüz bildirim yok. Size görev atandığında veya atadığınız görev yanıtlandığında burada görünecek.</p>
            : (
              <ul className="inbox-list">
                {inbox.items.map((item) => (
                  <li key={item.id}>
                    <button className={`inbox-item ${item.read && !seenUnread.has(item.id) ? "" : "unread"}`} onClick={() => openItem(item)}>
                      <span className="inbox-dot" aria-hidden="true" />
                      <span className="inbox-copy">
                        <strong>{item.title}</strong>
                        <span>{item.body}</span>
                        <small>{relativeTime(item.createdAt, now)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

          <div className="device-setting">
            {error && <p className="login-error panel-error" role="alert">{error}</p>}
            {status === "ios-install" && (
              <p className="panel-text">iPhone'da anlık bildirim için Safari'de <b>Paylaş → Ana Ekrana Ekle</b>'yi seçin ve uygulamayı ana ekrandan açın.</p>
            )}
            {status === "denied" && <p className="panel-text">Bildirim izni engellenmiş; tarayıcı veya telefon ayarlarından izin verin.</p>}
            {status === "not-configured" && <p className="panel-text">{configError}</p>}
            {status === "unsupported" && <p className="panel-text">Bu tarayıcı anlık bildirimleri desteklemiyor.</p>}
            {status === "local" && (
              <p className="panel-text">Bu cihaz anlık bildirim servisine bağlanamıyor (ağ veya kurum politikası). Ev Defteri açıkken bildirimler yine gösterilir.</p>
            )}
            {(status === "on" || status === "off" || status === "local") && (
              <div className="device-row">
                <span>Bu cihazda anlık bildirim: <b>{deviceLabel}</b></span>
                {status === "off"
                  ? <button className="link-button" disabled={busy} onClick={enable}>Aç</button>
                  : <button className="link-button" disabled={busy} onClick={disable}>Kapat</button>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
