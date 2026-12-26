import { Baby, Bank, Briefcase, Bus, DeviceMobile, DotsThree, FilmSlate, Gift, GraduationCap, HandHeart, Heartbeat, HouseLine, Receipt, ShieldCheck, ShoppingBag, Storefront, Student, Tag, TrendUp, ForkKnife, User, Wallet, type Icon } from "@phosphor-icons/react";
import type { CatalogRecord } from "@/lib/finance/types";
import { ICON_MD } from "../../shared/ui/icon-size";

const ICONS: Readonly<Record<string, Icon>> = {
  food: ForkKnife, transport: Bus, shopping: ShoppingBag, housing: HouseLine, communication: DeviceMobile, personal: User, family: Baby, health: Heartbeat,
  education: GraduationCap, entertainment: FilmSlate, insurance: ShieldCheck, dues_taxes: Receipt, finance_fees: Bank, social: HandHeart, other_expense: DotsThree,
  salary: Wallet, business_income: Briefcase, investment_income: TrendUp, gifts_received: Gift, grants: Student, resale_income: Storefront, other_income: DotsThree,
};

/** Ikon mengikuti kategori utamanya; kategori buatan sendiri memakai label. */
export function CategoryIcon({ item }: { item: CatalogRecord }) {
  const Shape = (item.systemKey && ICONS[item.systemKey]) || Tag;
  return <Shape size={ICON_MD} aria-hidden="true" />;
}
