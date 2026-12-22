import { useEffect, useRef, useState } from "react";

type Status = "loading" | "unsupported" | "ios-install" | "not-configured" | "denied" | "off" | "on";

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

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") return body.error;
  } catch {
    // Yanıt JSON değilse genel mesaj kullanılır.
  }
  return "İstek tamamlanamadı.";
}

export default function NotificationCenter({ onMessage }: { onMessage: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [configError, setConfigError] = useState("");
  const [busy, setBusy] = useState(false);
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
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (active) setStatus(subscription && Notification.permission === "granted" ? "on" : "off");
    }
    detect().catch(() => { if (active) setStatus("unsupported"); });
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
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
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
      setStatus("on");
      onMessage("Bildirimler bu cihazda açıldı");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Bildirimler açılamadı.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscriptions", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setStatus("off");
      onMessage("Bildirimler bu cihazda kapatıldı");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      if (!response.ok) throw new Error(await readError(response));
      const { delivered } = await response.json() as { delivered: number };
      onMessage(delivered > 0 ? `Test bildirimi ${delivered} cihaza gönderildi` : "Bildirim gönderilemedi; bildirimleri yeniden açmayı deneyin");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "Test bildirimi gönderilemedi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="theme-picker" ref={containerRef}>
      <button
        className="icon-button notification-button"
        aria-label="Bildirimler"
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
      >
        ♡{status === "off" && <i />}
      </button>
      {open && (
        <div className="theme-panel notification-panel" id="notification-panel" role="dialog" aria-label="Bildirim ayarları">
          <p className="theme-panel-title">Bildirimler</p>
          {status === "loading" && <p className="panel-text">Kontrol ediliyor...</p>}
          {status === "unsupported" && <p className="panel-text">Bu tarayıcı anlık bildirimleri desteklemiyor. Chrome, Edge, Firefox veya Safari'nin güncel sürümünü deneyin.</p>}
          {status === "ios-install" && (
            <div className="panel-text">
              <p>iPhone'da bildirim almak için Ev Defteri'ni ana ekrana ekleyin:</p>
              <ol>
                <li>Safari'de <b>Paylaş</b> düğmesine dokunun.</li>
                <li><b>Ana Ekrana Ekle</b>'yi seçin.</li>
                <li>Uygulamayı ana ekrandaki simgeden açıp buradan bildirimleri açın.</li>
              </ol>
            </div>
          )}
          {status === "not-configured" && <p className="panel-text">{configError}</p>}
          {status === "denied" && <p className="panel-text">Bildirim izni bu cihazda engellenmiş. Tarayıcı veya telefon ayarlarından Ev Defteri için bildirimlere izin verin, sonra sayfayı yenileyin.</p>}
          {status === "off" && (
            <>
              <p className="panel-text">Size görev atandığında, atadığınız görev yanıtlandığında veya tamamlandığında bu cihaza bildirim gelsin.</p>
              <button className="panel-button primary" disabled={busy} onClick={enable}>Bu cihazda bildirimleri aç</button>
            </>
          )}
          {status === "on" && (
            <>
              <p className="panel-text">✓ Bu cihazda bildirimler açık.</p>
              <button className="panel-button primary" disabled={busy} onClick={sendTest}>Test bildirimi gönder</button>
              <button className="panel-button" disabled={busy} onClick={disable}>Bu cihazda kapat</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
