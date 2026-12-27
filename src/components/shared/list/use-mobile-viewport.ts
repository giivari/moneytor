"use client";

import { useSyncExternalStore } from "react";
import { PHONE_QUERY } from "../ui/phone-query";

function subscribe(callback: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function useMobileViewport() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches, () => true);
}
