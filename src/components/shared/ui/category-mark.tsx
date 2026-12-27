import type { ReactNode } from "react";
import {
  ArrowsLeftRight, Bank, Briefcase, Car, Coins, CreditCard, DeviceMobile, DotsThreeCircle, FilmSlate, ForkKnife, Gift, GraduationCap,
  HandCoins, HandHeart, Heartbeat, House, Medal, Receipt, Recycle, Scales, ShoppingBag, Storefront, Tag, TrendUp, Umbrella, User, UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { FinanceActivity } from "@/lib/finance/types";
import { ICON_SM } from "./icon-size";

/** Warna lembut yang sudah ada di tokens.css. Dua kategori boleh berwarna sama; ikonnya tidak, dan namanya selalu tertulis. */
export const CATEGORY_TINTS = ["home", "transactions", "sync", "assets", "credit", "investments", "planning", "insights"] as const;
export type CategoryTint = (typeof CATEGORY_TINTS)[number];

/** Kategori utama bawaan, menurut tiga angka terakhir id tetapnya (migrasi 002 dan 019). */
const BUILT_IN: Record<string, readonly [Icon, CategoryTint]> = {
  "001": [ForkKnife, "insights"], "002": [Car, "home"], "003": [ShoppingBag, "assets"], "004": [Coins, "home"],
  "101": [House, "investments"], "102": [DeviceMobile, "sync"], "103": [User, "credit"], "104": [UsersThree, "transactions"],
  "105": [Heartbeat, "credit"], "106": [GraduationCap, "transactions"], "107": [FilmSlate, "assets"], "108": [Umbrella, "sync"],
  "109": [Bank, "home"], "110": [Receipt, "planning"], "111": [HandHeart, "insights"], "112": [DotsThreeCircle, "planning"],
  "113": [Briefcase, "investments"], "114": [Storefront, "planning"], "115": [TrendUp, "investments"], "116": [Gift, "assets"],
  "117": [Medal, "transactions"], "118": [Recycle, "sync"],
};
const BUILT_IN_ID = /^50000000-0000-4000-8000-000000000(\d{3})$/;

/** Ikon dan warna tetap sebuah kategori utama. Kategori utama buatan sendiri memakai ikon label dengan warna tetap dari id-nya. */
export function categoryLook(rootId: string): readonly [Icon, CategoryTint] {
  const known = BUILT_IN[BUILT_IN_ID.exec(rootId)?.[1] ?? ""];
  if (known) return known;
  let sum = 0;
  for (const letter of rootId) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return [Tag, CATEGORY_TINTS[sum % CATEGORY_TINTS.length]];
}

/** Kotak ikon di awal baris. Selalu berdampingan dengan namanya, jadi disembunyikan dari pembaca layar. */
export const Mark = ({ tint, children }: { tint?: CategoryTint; children: ReactNode }) => <span className="mark" data-tint={tint} aria-hidden="true">{children}</span>;

/** Ikon kategori. `rootId` kategori utamanya; null berarti belum atau tanpa kategori. */
export function CategoryMark({ rootId, unset = Tag }: { rootId: string | null | undefined; /** Ikon saat kosong. */ unset?: Icon }) {
  if (!rootId) { const Unset = unset; return <Mark><Unset size={ICON_SM} /></Mark>; }
  const [Shape, tint] = categoryLook(rootId);
  return <Mark tint={tint}><Shape size={ICON_SM} /></Mark>;
}

const KIND_ICONS: Partial<Record<FinanceActivity["kind"], Icon>> = { transfer: ArrowsLeftRight, borrow: HandCoins, repay: CreditCard, adjustment: Scales };

/** Ikon sebuah transaksi: kategorinya, atau jenisnya bila jenis itu memang tidak berkategori. */
export function ActivityMark({ item }: { item: Pick<FinanceActivity, "kind" | "categoryId" | "categoryRootId"> }) {
  return <CategoryMark rootId={KIND_ICONS[item.kind] ? null : item.categoryRootId ?? item.categoryId} unset={KIND_ICONS[item.kind]} />;
}
