export type SyncProvider = "mandiri_livin" | "bni_wondr" | "shopee" | "custom";
export type SyncDraftKind = "expense" | "income" | "transfer";
export type SyncDraftStatus = "pending" | "confirmed" | "dismissed" | "merged";

export const SYNC_PROVIDERS: readonly SyncProvider[] = ["mandiri_livin", "bni_wondr", "shopee", "custom"];

export const SYNC_PROVIDER_LABELS: Record<SyncProvider, string> = {
  mandiri_livin: "Livin' Mandiri",
  bni_wondr: "wondr by BNI",
  shopee: "Shopee",
  custom: "Bank / E-Wallet Lain",
};

export const SYNC_PROVIDER_DEFAULT_DOMAINS: Record<Exclude<SyncProvider, "custom">, string> = {
  mandiri_livin: "bankmandiri.co.id",
  bni_wondr: "bni.co.id",
  shopee: "shopee.co.id",
};

export type RawEmailPayload = {
  messageId?: string;
  from?: string;
  subject?: string;
  receivedAt?: string;
  bodyText?: string;
  bodyHtml?: string;
};

export type ParsedEmailTransaction = {
  externalKey: string;
  provider: SyncProvider;
  senderDomain?: string | null;
  kind: SyncDraftKind;
  occurredAt: string;
  amountMinor: string;
  feeMinor: string;
  currency: string;
  merchantName: string;
  referenceCode: string | null;
  accountHint: string | null;
  note: string;
  isShopeeLike?: boolean;
};

export type SyncDraftRecord = {
  id: string;
  externalKey: string;
  provider: SyncProvider;
  kind: SyncDraftKind;
  status: SyncDraftStatus;
  occurredAt: string;
  amountMinor: string;
  feeMinor: string;
  currency: string;
  exponent: number;
  merchantName: string;
  referenceCode: string | null;
  accountHint: string | null;
  suggestedAssetId: string | null;
  suggestedCategoryId: string | null;
  note: string | null;
  enrichmentNote: string | null;
  confirmedActivityId: string | null;
  resolvedAt: string | null;
  createdAt: string;
};

export type SyncSourceMapping = {
  id: string;
  provider: SyncProvider;
  senderDomain: string;
  label: string | null;
  isEnabled: boolean;
  accountHint: string;
  assetId: string;
  assetName: string;
  updatedAt: string;
};

export type SyncPendingSummary = {
  id: string;
  provider: SyncProvider;
  kind: SyncDraftKind;
  occurredAt: string;
  amountMinor: string;
  feeMinor: string;
  currency: string;
  exponent: number;
  merchantName: string;
  enrichmentNote: string | null;
};

export type SyncBankAdminFeeItem = {
  assetId: string;
  assetName: string;
  currency: string;
  exponent: number;
  adminFeeMinor: string;
  autoPostAdminFee: boolean;
  schedule: SyncAdminFeeSchedule | null;
  recordedThisMonth: boolean;
  recordedActivityId: string | null;
  recordedOccurredAt: string | null;
  /** Tanggal Jakarta (YYYY-MM-DD) pencatatan terakhir bulan ini. */
  recordedOn: string | null;
};

/** Jadwal biaya admin yang aktif; `nextOn` null bila tanggal berikutnya belum dibuat. */
export type SyncAdminFeeSchedule = { nextOn: string | null };

/** Isi respons 409 saat pencatatan biaya admin butuh konfirmasi. `token` hanya sah untuk akun, bulan, nominal, dan keadaan ini. */
export type SyncAdminFeeConfirmation = {
  token: string;
  month: string;
  recorded: { count: number; on: string; amountMinor: string } | null;
  schedule: SyncAdminFeeSchedule | null;
};

export type SyncWorkspaceData = {
  ready: boolean;
  pendingCount: number;
  drafts: SyncDraftRecord[];
  mappings: SyncSourceMapping[];
  bankAdminFees?: SyncBankAdminFeeItem[];
  activeDomains?: string[];
  gmailQuery?: string;
};

export type WalletRecapPlan = {
  recordedMinor: string;
  physicalMinor: string;
  differenceMinor: string;
  absDifferenceMinor: string;
  status: "balanced" | "shortage" | "surplus";
  suggestedKind: "expense" | "income" | null;
};

export class SyncError extends Error {}
