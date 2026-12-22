export type ThemeMode = "light" | "dark" | "system";

export type ThemePreference = {
  mode: ThemeMode;
  accent: string;
};

export const THEME_STORAGE_KEY = "evdefteri-theme";

// Each id needs a matching :root[data-accent="..."] rule in styles.css.
export const accents = [
  { id: "gul", name: "Gül Kurusu", color: "#b04f6c" },
  { id: "mercan", name: "Mercan", color: "#cf5f4f" },
  { id: "kiremit", name: "Kiremit", color: "#b5653d" },
  { id: "bal", name: "Bal", color: "#b8862b" },
  { id: "zeytin", name: "Zeytin", color: "#6f8a3c" },
  { id: "adacayi", name: "Adaçayı", color: "#4f8a6c" },
  { id: "deniz", name: "Deniz", color: "#2a8585" },
  { id: "gokyuzu", name: "Gökyüzü", color: "#3f7cc4" },
  { id: "lacivert", name: "Lacivert", color: "#3c4f8f" },
  { id: "lavanta", name: "Lavanta", color: "#7d66a8" },
  { id: "erik", name: "Erik", color: "#7b3f74" },
  { id: "orkide", name: "Orkide", color: "#b8488f" },
] as const;

export const modes: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "Açık" },
  { id: "dark", label: "Koyu" },
  { id: "system", label: "Sistem" },
];

export const defaultTheme: ThemePreference = { mode: "light", accent: "gul" };

export function parseThemePreference(raw: string | null): ThemePreference {
  if (!raw) return defaultTheme;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return defaultTheme;
    const { mode, accent } = value as Record<string, unknown>;
    return {
      mode: modes.some((item) => item.id === mode) ? mode as ThemeMode : defaultTheme.mode,
      accent: accents.some((item) => item.id === accent) ? accent as string : defaultTheme.accent,
    };
  } catch {
    return defaultTheme;
  }
}

export function resolveMode(mode: ThemeMode, systemPrefersDark: boolean): "light" | "dark" {
  if (mode === "system") return systemPrefersDark ? "dark" : "light";
  return mode;
}
