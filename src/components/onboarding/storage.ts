const STORAGE_KEY = "moneytor:feature-onboarding:v1";

export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function readSeenTours(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function writeSeenTours(map: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function findVisibleTarget(selectorList?: string): HTMLElement | null {
  if (typeof document === "undefined" || !selectorList) return null;
  const selectors = selectorList
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const selector of selectors) {
    try {
      const elements = document.querySelectorAll<HTMLElement>(selector);
      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        if (
          rect.width > 8 &&
          rect.height > 8 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0"
        ) {
          return el;
        }
      }
    } catch {
      // Ignore invalid selector fallback
    }
  }
  return null;
}
