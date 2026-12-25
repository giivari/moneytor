# Peta Navigasi Kode — moneytor

Panduan cepat lokasi file per fitur tanpa detail fungsi/nomor baris agar tahan lama. Perbarui dokumen ini hanya saat menambah, memindah, atau menghapus fitur/file utama.

---

## 1. Tabel Routing Fitur → File

| Fitur / Area | Halaman & UI | API Route | Logic & DB (`src/lib`) | Tes Terkait |
|---|---|---|---|---|
| **Beranda (Home)** | `src/app/page.tsx`, `home.css`, `src/components/home/*`, `quick-add.tsx` | `api/home/preferences` (410) | `finance/summary.ts`, `domain/home-briefing.ts`, `domain/net-worth.ts` | `home-overview.test.mjs`, `home-briefing.test.mjs` |
| **Transaksi & Editor** | `src/app/transactions/page.tsx`, `transactions.css`, `src/components/transactions/*` & `transactions/editor/*` | `api/finance/[operation]`, `api/finance/activities` | `finance/{service,split-bill-service,types}.ts`, `domain/{ledger,split-bill,transaction-preset,activity-totals}.ts` | `domain.test.mjs`, `transaction-editor-steps.test.mjs`, `transaction-preset.test.mjs`, `finance-db.test.mjs`, `split-bill-db.test.mjs`, `debt-activities-db.test.mjs` |
| **Draft Email, Cocokkan Saldo & Sumber Email** | `src/app/transactions/sync/{page,sync-page}.tsx`, `sync.css`, `src/app/transactions/balance/page.tsx`, `src/app/settings/sync/page.tsx`, `src/components/sync/*` | `api/sync`, `api/sync/ingest` | `sync/{types,auth,domain-config,draft-form,merge,service,admin-fee}.ts`, `sync/parsers/{common,mandiri-livin,bni-wondr,shopee,generic,index}.ts` | `sync-domain.test.mjs`, `sync-db.test.mjs`, `sync-draft-form.test.mjs`, `sync-ui.test.mjs` |
| **Aset & Rekening** | `src/app/assets/page.tsx`, `assets.css`, `src/components/assets/*` | `api/finance/[operation]` | `repositories/{assets,asset-admin-sync,asset-detail,lifecycle}.ts`, `domain/{asset-classification,asset-terms}.ts` | `asset-class-insert.test.mjs`, `finance-db.test.mjs`, `reconcile-db.test.mjs` |
| **Kredit, Cicilan & Talangan** | `src/app/credit/page.tsx`, `credit.css`, `src/components/credit/*`, `settle-receivable-dialog.tsx`, `pay-bill-button.tsx` | `api/finance/[operation]` | `domain/{credit,credit-purchase,credit-overview,receivable-settlement}.ts`, `finance/receivable-settlement-service.ts` | `credit-page.test.mjs`, `credit-redesign.test.mjs`, `credit-overview.test.mjs`, `credit-installment-db.test.mjs`, `receivable-settlement-*.test.mjs` |
| **Investasi & Cron Harga** | `src/app/assets/investments/page.tsx`, `investments.css`, `src/components/investments/*` (`investment-manager`, `use-investment-workspace`, `investment-{holdings,trades,market}-tab`, `trade-form-fields`, `pending-orders-section`, `settle-pending-order-dialog`, dll.) | `api/investments/[operation]`, `api/cron/refresh-prices` | `investments/{service,read,math,providers,workflow,trade-form,display,validation,cron-auth,types}.ts` | `investment-domain.test.mjs`, `investment-display.test.mjs`, `investment-workflow.test.mjs`, `investment-trade-form.test.mjs`, `investment-db.test.mjs` |
| **Perencanaan (Planning)** | `src/app/planning/page.tsx`, `planning.css`, `src/components/planning/*` | `api/planning` | `planning/{repository,list-order,period}.ts`, `domain/planning.ts` | `planning-domain.test.mjs`, `available-funds.test.mjs`, `planning-db.test.mjs` |
| **Analitik (Insights)** | `src/app/insights/page.tsx`, `insights.css`, `src/components/insights/**` (barrel root: `insights-visuals`) | `api/analytics` | `analytics/{service,queries,domain,cashflow-metrics,periods,filters,presentation,visuals,types}.ts` | `analytics-domain.test.mjs`, `insights-*.test.mjs`, `analytics-db.test.mjs` |
| **Otomatisasi & Alokasi** | `src/app/transactions/automation/**`, `automation.css`, `src/components/automation/*` (barrel root: `automation-workspace`, `allocation-review`, `automation-confirm-button`) | `api/automation/**` | `automation/*` (`service`, `reconcile`, `schedule`, `income-events`, `composable-*`, `allocation-*`, `review-*`) | `automation-*.test.mjs`, `allocation-*.test.mjs`, `income-event-*.test.mjs`, `composable-*.test.mjs` |
| **Impor Data (CSV/XLSX)** | `src/app/transactions/imports/page.tsx`, `src/components/imports/*` | `api/imports/[operation]` | `imports/{parser,service,types}.ts` | `import-domain.test.mjs`, `import-db.test.mjs` |
| **Ekspor & Migrasi Workbook** | `src/app/settings/data/page.tsx`, `src/components/settings/data-tools-workspace.tsx`, `export-menu-button.tsx`, `export-download.ts` | `api/exports/[operation]` | `exports/{service,format,csv-format,xlsx-format,pdf-format,workbook-accounts-parser,workbook-migration,summary,size-limit}.ts` | `export-domain.test.mjs`, `audit-batch2.test.mjs` |
| **Katalog & Pengaturan** | `src/app/settings/**`, `settings.css`, `src/components/settings/*`, `src/components/catalogs/*`, `inline-catalog-select.tsx` | `api/finance/[operation]`, `api/audit/logs` | `repositories/catalogs.ts`, `domain/{catalog,provider-marks}.ts`, `settings/catalog-sections.ts`, `audit/{types,sanitizer,service}.ts` | `catalog-doc.test.mjs`, `catalog-db.test.mjs`, `catalog-readonly-db.test.mjs`, `audit-domain.test.mjs`, `audit-ui.test.mjs` |
| **Autentikasi & Keamanan** | `src/app/{unlock,enroll,recover,settings/security}/**`, `auth.css`, `src/components/auth/*` | `api/auth/[operation]` | `auth/{service,session,store,primitives,http,config}.ts` | `auth.test.mjs`, `auth-http.test.mjs`, `auth-db.test.mjs` |
| **Operasional & Health** | — | `api/health` | `ops/{production-readiness,observability,backup-integrity}.ts`, `db/{pool,readiness,required-migration}.ts` | `architecture-guard.test.mjs`, `health-migration.test.mjs`, `production-readiness.test.mjs`, `user-migrate-db.test.mjs` |

---

## 2. Peta Shared & Primitives

- **Layout & Navigasi:** `src/app/layout.tsx`, `src/components/shared/layout/*` (`app-shell`, `app-link`, `navigation`, `draft-count`, `page-tabs`, `excel-status-bar`, `global-search`, `use-activity-search`, `theme-toggle`, `privacy-toggle`, `privacy-mask`, `page-ready`, `folder-panel`, `folder-preference`, `page-views`, `page-header`, `command-bar`, `quick-add-shortcut`, `brand-identity`, `quick-add`, `route-loading`), `src/components/onboarding/*` (`feature-onboarding`, `geometry`, `storage`, `tours`).
- **Tes UI & Onboarding:** lihat `package.json` (`test:ui`), termasuk `onboarding-ui.test.mjs`.
- **List & Data Presentation:** `src/components/shared/list/*` (`financial-data-table`, `compact-financial-row`, `money-movement-row`, `list-{content,filter-control,sort-control,toolbar}`, `use-{list-request,list-sort,search-location,mobile-viewport,progressive-list}`).
- **Primitif UI & Form Bersama:** `src/components/shared/ui/*` (`ui`, `modal-dialog`, `inspector`, `inspector-facts`, `entity-details`, `financial-amount`, `section-heading`, `loading-indicator`, `lifecycle-confirmation`, `optional-charges-editor`, `optional-form-section`, `finance-feedback`, `finance-form-hooks`, `inline-catalog-select`, `export-menu-button`, `provider-brand-mark`, `busy-label`, `responsive-{disclosure,label}`, `compact-{choice,form-section}`).
- **Barrel / Entry Lintas Fitur (root `src/components/`):** `assets-manager`, `investment-manager`, `planning-manager`, `credit-overview`, `catalog-manager`, `import-workspace`, `sync-workspace`, `transaction-editor`, `transactions-{view,tabs}`, `activity-page`, `automation-workspace`, `allocation-review`, `automation-confirm-button`, `insights-visuals`, `feature-onboarding`, `pay-bill-button`, `settle-receivable-dialog`.
- **Design Tokens & Stylesheet Global:** `src/app/tokens.css` (satu-satunya `:root`), `globals.css`, `shell-nav.css`, `inspector.css`, `page-header.css`, `status-bar.css`, `ui.css`, `forms.css`, `typography.css`, `density.css`, `responsive.css`, `data-presentation.css`, `visual.css`, `interaction.css`, `onboarding.css`, `controls.css` (dimuat terakhir: tombol nonaktif, menyimpan, dan hapus final).
- **Uang (`bigint`) & Format:** `src/lib/domain/money.ts`, `src/lib/finance/format.ts`, `src/lib/format/date.ts`, `src/lib/list-order.ts`.
- **HTTP, DB & Skrip CLI:** `src/lib/http/{bounded-text,public-error}.ts`, `src/lib/db/*`, `db/migrations/001..030_*.sql`, `scripts/{migrate,vercel-db-setup,backup-drill,contract-examples,user-migrate,user-migrate-core,test-db-all,gmail-sync.gs}`.

---

## 3. Panduan Cepat ("Kalau mau ubah X, buka Y")

1. **Tambah atau ubah field/langkah transaksi:** buka `src/components/transactions/editor/*` (state tetap di induk), lalu `src/lib/domain/transaction-preset.ts` & `src/lib/finance/service.ts` (+ perbarui `docs/CONTRACT.md` bila payload/respons berubah).
2. **Ubah aturan kredit, cicilan, atau jatuh tempo:** buka `src/lib/domain/{credit,credit-purchase,credit-overview}.ts`, `src/lib/repositories/assets.ts`, dan UI di `src/components/credit/*` + `src/components/assets/*`.
3. **Ubah perhitungan analitik, arus kas, atau grafik:** buka `src/lib/analytics/{cashflow-metrics,domain,queries,visuals}.ts` dan UI di `src/components/insights/{cashflow,report,visuals}/*`.
4. **Ubah tampilan kartu, warna, atau tema gelap/terang:** ubah token di `src/app/tokens.css` dan primitif di `src/app/{ui,forms,shell-nav,inspector}.css` (selalu patuhi `docs/FRONTEND.md` & `npm run lint:css`).
5. **Tambah atau ubah endpoint API:** buka `src/app/api/<domain>/**/route.ts`, pastikan validasi sesi (`src/lib/auth/session.ts`) & origin CSRF (`src/lib/auth/http.ts`), lalu delegasikan logika ke `src/lib/<domain>/`.
6. **Tambah migrasi skema database:** buat file baru bernomor berikutnya di `db/migrations/`, perbarui `src/lib/db/required-migration.ts`, dan verifikasi lewat `npm run db:list` + tes DB terisolasi (jangan ubah migrasi lama).
7. **Tambah atau ubah katalog bawaan:** perbarui `docs/CATALOG.md` terlebih dahulu, buat migrasi seed baru dengan `system_key`, lalu jalankan `tests/catalog-doc.test.mjs`.
8. **Tambah file tes baru:** buat `tests/<nama>.test.mjs` dan **daftarkan manual** di `package.json` (`test:unit` / `test:ui` / script `test:*:db`). Tes `*-db` juga didaftarkan di `scripts/test-db-all.mjs`.
