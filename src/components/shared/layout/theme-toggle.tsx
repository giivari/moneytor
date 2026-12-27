"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { ICON_MD } from "../ui/icon-size";

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** Tema dipilih skrip di layout.tsx sebelum halaman digambar (pilihan tersimpan, atau tema sistem). */
export function useTheme() {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.getAttribute("data-theme") === "dark", () => false);
  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("moneytor-theme", theme);
    } catch {
      // Ignore storage restriction
    }
  }
  return { dark, toggle };
}

export function ThemeToggle() {
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      className="icon-button theme-toggle-trigger"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? "Ubah ke mode terang" : "Ubah ke mode gelap"}
      title={dark ? "Mode terang" : "Mode gelap"}
    >
      {dark ? <Sun size={ICON_MD} aria-hidden="true" /> : <Moon size={ICON_MD} aria-hidden="true" />}
    </button>
  );
}
