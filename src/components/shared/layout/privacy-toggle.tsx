"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";
import { ICON_MD } from "../ui/icon-size";
import { PRIVACY_CHANGE_EVENT, PRIVACY_STORAGE_KEY, readPrivacyHidden, startReadyFallback, syncPrivacy } from "./privacy-mask";

function subscribePrivacy(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(PRIVACY_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(PRIVACY_CHANGE_EVENT, callback);
  };
}

export function PrivacyAmountToggle({ className = "icon-button" }: { className?: string }) {
  const hidden = useSyncExternalStore(subscribePrivacy, readPrivacyHidden, () => false);

  // syncPrivacy membaca localStorage sendiri: saat hydration `hidden` masih false, dan memakainya akan membuka penutup.
  useLayoutEffect(syncPrivacy, [hidden]);
  useLayoutEffect(() => {
    // Halaman yang dipulihkan tombol Kembali tidak menerima event "storage" selama tersimpan.
    window.addEventListener("pageshow", syncPrivacy);
    const stopFallback = startReadyFallback();
    return () => {
      window.removeEventListener("pageshow", syncPrivacy);
      stopFallback();
    };
  }, []);

  function togglePrivacy() {
    try {
      if (hidden) window.localStorage.removeItem(PRIVACY_STORAGE_KEY);
      else window.localStorage.setItem(PRIVACY_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in private browsing
    }
    window.dispatchEvent(new Event(PRIVACY_CHANGE_EVENT));
  }

  return (
    <button
      type="button"
      className={`${className} privacy-toggle-trigger`}
      onClick={togglePrivacy}
      aria-pressed={hidden}
      aria-label={hidden ? "Tampilkan nominal uang" : "Sembunyikan nominal uang"}
      title={hidden ? "Tampilkan nominal uang" : "Sembunyikan nominal uang"}
    >
      {hidden ? <EyeSlash size={ICON_MD} aria-hidden="true" /> : <Eye size={ICON_MD} aria-hidden="true" />}
    </button>
  );
}
