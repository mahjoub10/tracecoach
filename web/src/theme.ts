export type Theme = "auto" | "light" | "dark";
const KEY = "theme";

export const readTheme = (): Theme => {
  const saved = localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "auto";
};

export function applyTheme(theme = readTheme()): void {
  localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme;
}
