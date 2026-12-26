"use client";

import { useEffect, type RefObject } from "react";

/** Di ponsel, keyboard menutupi bagian bawah layar tanpa mengubah tinggi halaman. Form mengikuti bagian yang benar-benar terlihat. */
export function useVisibleHeight(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const apply = () => {
      target.current?.style.setProperty("--visible-height", `${viewport.height}px`);
      target.current?.style.setProperty("--visible-top", `${viewport.offsetTop}px`);
    };
    apply();
    viewport.addEventListener("resize", apply);
    viewport.addEventListener("scroll", apply);
    return () => {
      viewport.removeEventListener("resize", apply);
      viewport.removeEventListener("scroll", apply);
    };
  }, [target]);
}
