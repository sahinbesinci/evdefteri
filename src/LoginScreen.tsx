import { useEffect, useRef, useState } from "react";
import HouseLogo from "./HouseLogo";
import ThemePicker from "./ThemePicker";

export type User = {
  email: string;
  name: string;
  picture: string | null;
};

type GoogleCredentialResponse = { credential?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select?: boolean;
            ux_mode?: "popup" | "redirect";
          }): void;
          renderButton(element: HTMLElement, options: Record<string, unknown>): void;
          disableAutoSelect(): void;
        };
      };
    };
  }
}

const GOOGLE_SCRIPT_URL = "https://accounts.google.com/gsi/client";

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_SCRIPT_URL}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Google giriş servisi yüklenemedi.")), { once: true });
    if (!existing) {
      script.src = GOOGLE_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") return body.error;
  } catch {
    // Yanıt JSON değilse genel mesaj gösterilir.
  }
  return fallback;
}

export default function LoginScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function signIn({ credential }: GoogleCredentialResponse) {
      if (!credential) return;
      setBusy(true);
      setError(null);
      try {
        const response = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        if (!response.ok) throw new Error(await readError(response, "Giriş yapılamadı."));
        const body = await response.json() as { user: User };
        if (!cancelled) onLogin(body.user);
      } catch (signInError) {
        if (!cancelled) setError(signInError instanceof Error ? signInError.message : "Giriş yapılamadı.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    }

    async function setup() {
      try {
        const response = await fetch("/api/auth/config");
        if (!response.ok) throw new Error(await readError(response, "Giriş ayarları alınamadı."));
        const { clientId } = await response.json() as { clientId: string };
        await loadGoogleScript();
        if (cancelled || !buttonRef.current || !window.google) return;
        window.google.accounts.id.initialize({ client_id: clientId, callback: signIn, auto_select: false, ux_mode: "popup" });
        window.google.accounts.id.renderButton(buttonRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "signin_with",
          locale: "tr",
          width: 280,
        });
      } catch (setupError) {
        if (!cancelled) setError(setupError instanceof Error ? setupError.message : "Giriş hazırlanamadı.");
      }
    }

    void setup();
    return () => { cancelled = true; };
  }, [onLogin]);

  return (
    <main className="login-screen">
      <div className="login-theme"><ThemePicker /></div>
      <section className="login-card" aria-labelledby="login-title">
        <span className="brand-mark login-mark"><HouseLogo size={32} /></span>
        <p className="eyebrow">Ev Defteri</p>
        <h1 id="login-title">Hoş geldiniz <span className="wave">✿</span></h1>
        <p className="login-copy">Ortak planlarınıza ulaşmak için Google hesabınızla giriş yapın. Yalnızca davet edilen hesaplar girebilir.</p>
        <div className="google-button" ref={buttonRef} aria-busy={busy} />
        {busy && <p className="login-status" role="status">Giriş yapılıyor...</p>}
        {error && <p className="login-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
