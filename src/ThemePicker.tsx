import { useEffect, useRef, useState } from "react";
import {
  accents,
  modes,
  parseThemePreference,
  resolveMode,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "./theme";

const darkQuery = "(prefers-color-scheme: dark)";

function readStoredTheme(): ThemePreference {
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return parseThemePreference(null);
  }
}

function applyTheme(theme: ThemePreference) {
  const root = document.documentElement;
  root.dataset.accent = theme.accent;
  root.dataset.mode = resolveMode(theme.mode, window.matchMedia(darkQuery).matches);
  const background = getComputedStyle(root).backgroundColor;
  if (background) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", background);
}

export default function ThemePicker() {
  const [theme, setTheme] = useState(readStoredTheme);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // Görünüm tercihi saklanamazsa yalnızca bu oturumda geçerli olur.
    }
    if (theme.mode !== "system") return;
    const media = window.matchMedia(darkQuery);
    const onChange = () => applyTheme(theme);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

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

  return (
    <div className="theme-picker" ref={containerRef}>
      <button
        className="icon-button"
        aria-label="Görünüm ayarları"
        aria-expanded={open}
        aria-controls="theme-panel"
        onClick={() => setOpen((current) => !current)}
      >
        ◐
      </button>
      {open && (
        <div className="theme-panel" id="theme-panel" role="dialog" aria-label="Görünüm ayarları">
          <p className="theme-panel-title">Görünüm</p>
          <div className="theme-modes" role="group" aria-label="Tema modu">
            {modes.map((mode) => (
              <button
                key={mode.id}
                className={theme.mode === mode.id ? "selected" : ""}
                aria-pressed={theme.mode === mode.id}
                onClick={() => setTheme((current) => ({ ...current, mode: mode.id }))}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <p className="theme-panel-title">Renk</p>
          <div className="theme-swatches" role="group" aria-label="Renk seçeneği">
            {accents.map((accent) => (
              <button
                key={accent.id}
                className={`theme-swatch ${theme.accent === accent.id ? "selected" : ""}`}
                style={{ backgroundColor: accent.color }}
                title={accent.name}
                aria-label={accent.name}
                aria-pressed={theme.accent === accent.id}
                onClick={() => setTheme((current) => ({ ...current, accent: accent.id }))}
              >
                {theme.accent === accent.id && "✓"}
              </button>
            ))}
          </div>
          <p className="theme-current">{accents.find((accent) => accent.id === theme.accent)?.name}</p>
        </div>
      )}
    </div>
  );
}
