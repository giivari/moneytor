"use client";

import { useSyncExternalStore } from "react";

/** Susunan form: `wide` dua panel (mulai 1024px), `middle` satu kolom, `phone` layar ponsel (sampai 767px). */
export type FormMode = "wide" | "middle" | "phone";
const WIDE = "(min-width: 1024px)", PHONE = "(max-width: 767px)";

function subscribe(changed: () => void) {
  const media = [WIDE, PHONE].map((query) => window.matchMedia(query));
  media.forEach((item) => item.addEventListener("change", changed));
  return () => media.forEach((item) => item.removeEventListener("change", changed));
}
const read = (): FormMode => (window.matchMedia(WIDE).matches ? "wide" : window.matchMedia(PHONE).matches ? "phone" : "middle");

export const useFormMode = () => useSyncExternalStore(subscribe, read, (): FormMode => "wide");
