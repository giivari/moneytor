/**
 * Mode privasi: menyamarkan nominal di teks dan atribut, dan menutup area isi sampai halaman siap disamarkan.
 *
 * Urutannya saat halaman dibuka dengan mode privasi menyala:
 * 1. PRIVACY_SCRIPT di <head> menutup area isi sebelum apa pun digambar.
 * 2. PageReady di tiap page.tsx memanggil markPageReady() begitu React selesai mengambil alih halaman itu.
 * 3. Nominal disamarkan, baru penutup dibuka, dalam satu langkah sebelum layar digambar lagi.
 * Menyamarkan sebelum langkah 2 akan mengubah teks yang masih dicocokkan React (hydration mismatch).
 */
export const PRIVACY_STORAGE_KEY = "moneytor.privacy.hideAmounts";
export const PRIVACY_CHANGE_EVENT = "moneytor:privacy-change";
/** Penutup yang lebih lama dari ini menampilkan kerangka abu-abu. */
export const COVER_SKELETON_DELAY_MS = 300;
/** Halaman tanpa PageReady (misalnya 404 bawaan) dibuka lewat jalur ini, tetap setelah disamarkan. */
const READY_FALLBACK_MS = 3000;

export const PRIVACY_SCRIPT = `try{if(localStorage.getItem("${PRIVACY_STORAGE_KEY}")==="1"){var p=document.documentElement;p.setAttribute("data-privacy","hidden");p.setAttribute("data-privacy-cover","on");setTimeout(function(){if(p.hasAttribute("data-privacy-cover"))p.setAttribute("data-privacy-cover","slow")},${COVER_SKELETON_DELAY_MS})}}catch(e){}`;

const AMOUNT_RE =
  /([+−-]?\s*(?:Rp\s*|(?:IDR|USD|EUR|SGD|JPY|GBP|AUD|MYR|CNY|CHF|CAD|HKD|KRW|THB|SAR)\s+))\d[\d.,]*(?:\s?(?:rb|jt|M|T)(?![\p{L}\d]))?/gu;
export const MASKED_ATTRIBUTES = ["title", "aria-label", "aria-valuetext", "aria-description", "placeholder", "alt"] as const;
const ATTRIBUTE_SELECTOR = MASKED_ATTRIBUTES.map((name) => `[${name}]`).join(",");
/** Bagian yang mungkin belum diambil alih React: isi halaman, dan potongan streaming yang menunggu dipindahkan. */
const UNHYDRATED_SELECTOR = "#main-content, [id^='S:']";

type Masked = { original: string; masked: string };
const maskedText = new WeakMap<Text, Masked>();
const maskedAttributes = new WeakMap<Element, Map<string, Masked>>();

let pageReady = false;
let observer: MutationObserver | null = null;

export function maskAmounts(input: string): string {
  return input.replace(AMOUNT_RE, "$1••••••");
}

function skips(element: Element | null): boolean {
  if (!element) return true;
  if (["SCRIPT", "STYLE", "TEXTAREA", "NOSCRIPT"].includes(element.tagName)) return true;
  if (!pageReady && element.closest(UNHYDRATED_SELECTOR)) return true;
  return Boolean(element.closest("[data-privacy-exempt='true']"));
}

function maskTextNode(node: Text) {
  const value = node.nodeValue ?? "";
  const masked = maskAmounts(value);
  if (masked === value || skips(node.parentElement)) return;
  maskedText.set(node, { original: value, masked });
  node.nodeValue = masked;
}

function maskElementAttributes(element: Element) {
  for (const name of MASKED_ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (!value) continue;
    const masked = maskAmounts(value);
    if (masked === value || skips(element)) continue;
    const saved = maskedAttributes.get(element) ?? new Map<string, Masked>();
    saved.set(name, { original: value, masked });
    maskedAttributes.set(element, saved);
    element.setAttribute(name, masked);
  }
}

function eachText(root: Node, visit: (node: Text) => void) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) visit(node as Text);
}

function maskTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return maskTextNode(root as Text);
  if (!(root instanceof Element)) return;
  eachText(root, maskTextNode);
  maskElementAttributes(root);
  root.querySelectorAll(ATTRIBUTE_SELECTOR).forEach(maskElementAttributes);
}

function restoreTree() {
  eachText(document.body, (node) => {
    const saved = maskedText.get(node);
    if (saved && node.nodeValue === saved.masked) node.nodeValue = saved.original;
    maskedText.delete(node);
  });
  document.body.querySelectorAll(ATTRIBUTE_SELECTOR).forEach((element) => {
    maskedAttributes.get(element)?.forEach((saved, name) => {
      if (element.getAttribute(name) === saved.masked) element.setAttribute(name, saved.original);
    });
    maskedAttributes.delete(element);
  });
}

function observe() {
  if (observer) return;
  // Callback berjalan sebelum layar digambar, jadi isi baru tidak sempat terlihat tanpa samaran.
  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes") maskElementAttributes(mutation.target as Element);
      else if (mutation.type === "characterData") maskTree(mutation.target);
      else mutation.addedNodes.forEach(maskTree);
    }
  });
  observer.observe(document.body, {
    childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...MASKED_ATTRIBUTES],
  });
}

export function readPrivacyHidden(): boolean {
  try {
    return window.localStorage.getItem(PRIVACY_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Menyamakan halaman dengan pilihan yang tersimpan. Aman dipanggil berulang. */
export function syncPrivacy() {
  const root = document.documentElement;
  if (readPrivacyHidden()) {
    root.setAttribute("data-privacy", "hidden");
    if (!pageReady && !root.hasAttribute("data-privacy-cover")) root.setAttribute("data-privacy-cover", "slow");
    observe();
    maskTree(document.body);
    if (pageReady) root.removeAttribute("data-privacy-cover");
  } else {
    observer?.disconnect();
    observer = null;
    root.removeAttribute("data-privacy");
    root.removeAttribute("data-privacy-cover");
    restoreTree();
  }
}

export function markPageReady() {
  if (pageReady) return;
  pageReady = true;
  syncPrivacy();
}

/** Jaring pengaman untuk halaman tanpa PageReady. Selama kerangka muat masih tampil, halamannya memang belum datang. */
export function startReadyFallback(): () => void {
  const timer = window.setInterval(() => {
    if (pageReady) return window.clearInterval(timer);
    if (document.readyState === "complete" && !document.querySelector("#main-content .page.route-loading")) markPageReady();
  }, READY_FALLBACK_MS);
  return () => window.clearInterval(timer);
}
