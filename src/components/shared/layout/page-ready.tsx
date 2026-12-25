"use client";

import { useLayoutEffect } from "react";
import { markPageReady } from "./privacy-mask";

/** Wajib ada di setiap page.tsx yang memakai kerangka aplikasi; dijaga tests/privacy-mask.test.mjs. */
export function PageReady() {
  useLayoutEffect(markPageReady, []);
  return null;
}
