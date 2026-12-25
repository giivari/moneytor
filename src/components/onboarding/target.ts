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
