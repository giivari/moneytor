const BROWSERS: readonly [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//, "Edge"], [/\b(?:OPR|OPiOS)\//, "Opera"], [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\//, "Firefox"], [/\b(?:Chrome|CriOS)\//, "Chrome"], [/\bVersion\/.*Safari\//, "Safari"],
];
const SYSTEMS: readonly [RegExp, string][] = [
  [/\biPhone\b/, "iPhone"], [/\biPad\b/, "iPad"], [/\bAndroid\b/, "Android"], [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"], [/\bMacintosh\b/, "Mac"], [/\bLinux\b/, "Linux"],
];

/** "Chrome · Windows" dari User-Agent. Hanya nama dari daftar di atas yang keluar, jadi isi header tidak pernah disimpan. */
export function deviceName(userAgent: string | null | undefined): string | null {
  const text = (userAgent ?? "").slice(0, 512), pick = (list: readonly [RegExp, string][]) => list.find(([pattern]) => pattern.test(text))?.[1];
  return [pick(BROWSERS), pick(SYSTEMS)].filter(Boolean).join(" · ") || null;
}
