// Menjalankan seluruh tes *-db ke PostgreSQL lokal: npm run test:db:all [-- nama-suite ...]
// Hanya 127.0.0.1. Kredensial 55433 dari .env.local, 55434 dari container uji; keduanya tidak pernah dicetak.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const CREDIT_CONTAINER = "moneytor-credit-verify";
const SHARED = "moneytor_composable_verify_1", CREDIT = "moneytor_credit_verify", RECONCILE = "moneytor_reconcile_verify";
const PARALLEL_SUITES = 3;
const SUITE_TIMEOUT_MS = 180_000;

/** Setiap file tests/*-db.test.mjs wajib ada di sini (dijaga tests/architecture-guard.test.mjs). Yang terlama lebih dulu. */
export const databaseSuites = [
  { name: "allocation", confirm: "MONEYTOR_ALLOCATION_DB_TEST", database: SHARED, port: "55433" },
  { name: "composable", confirm: "MONEYTOR_COMPOSABLE_DB_TEST", database: SHARED, port: "55433" },
  { name: "investment", confirm: "MONEYTOR_P4_DB_TEST", database: SHARED, port: "55433" },
  { name: "catalog", confirm: "MONEYTOR_CATALOG_DB_TEST", database: "moneytor_catalog_verify", port: "55434" },
  { name: "analytics", confirm: "MONEYTOR_ANALYTICS_DB_TEST", database: SHARED, port: "55433" },
  { name: "auth", confirm: "MONETA_AUTH_DB_TEST", database: "moneta_p2_verify", port: "55433" },
  { name: "automation", confirm: "MONEYTOR_AUTOMATION_DB_TEST", database: SHARED, port: "55433" },
  { name: "catalog-readonly", confirm: "MONEYTOR_RECONCILE_DB_TEST", database: RECONCILE, port: "55434" },
  { name: "credit-installment", confirm: "MONEYTOR_CREDIT_DB_TEST", database: CREDIT, port: "55434" },
  { name: "debt-activities", confirm: "MONEYTOR_CREDIT_DB_TEST", database: CREDIT, port: "55434" },
  { name: "export", confirm: "MONEYTOR_EXPORT_DB_TEST", database: SHARED, port: "55433" },
  { name: "finance", confirm: "MONEYTOR_P3_DB_TEST", database: SHARED, port: "55433" },
  { name: "import", confirm: "MONEYTOR_P4_DB_TEST", database: SHARED, port: "55433" },
  { name: "income-event", confirm: "MONEYTOR_EVENT_DB_TEST", database: SHARED, port: "55433" },
  { name: "non-routine", confirm: "MONEYTOR_NON_ROUTINE_DB_TEST", database: SHARED, port: "55433" },
  { name: "planning", confirm: "MONEYTOR_P5_DB_TEST", database: SHARED, port: "55433" },
  { name: "presentation", confirm: "MONEYTOR_PRESENTATION_DB_TEST", database: SHARED, port: "55433" },
  { name: "receivable-settlement", confirm: "MONEYTOR_CREDIT_DB_TEST", database: CREDIT, port: "55434" },
  { name: "reconcile", confirm: "MONEYTOR_RECONCILE_DB_TEST", database: RECONCILE, port: "55434" },
  { name: "search", confirm: "MONEYTOR_SEARCH_DB_TEST", database: SHARED, port: "55433" },
  { name: "split-bill", confirm: "MONEYTOR_CREDIT_DB_TEST", database: CREDIT, port: "55434" },
  { name: "sync", confirm: "MONEYTOR_SYNC_DB_TEST", database: SHARED, port: "55433" },
  { name: "user-migrate", confirm: "MONEYTOR_CREDIT_DB_TEST", database: CREDIT, port: "55434" },
];

export function unregisteredDatabaseTests(files) {
  const known = new Set(databaseSuites.map((suite) => `${suite.name}-db.test.mjs`));
  return files.filter((file) => file.endsWith("-db.test.mjs") && !known.has(file));
}

export function assertLocal(raw, port) {
  const url = new URL(raw);
  if (url.hostname !== "127.0.0.1" || url.port !== port) throw new Error(`Alamat database uji harus 127.0.0.1:${port}. Tes dihentikan.`);
  return url;
}

/** Variabel aplikasi dan database dibuang supaya tes tidak mungkin memakai konfigurasi produksi. */
export function cleanEnvironment(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/^(DATABASE_URL|POSTGRES|PG|NEON|MONETA_|MONEYTOR_|CRON_|SYNC_)/i.test(key)));
}

/** Lolos hanya bila ada tes yang benar-benar berjalan: suite yang dilewati dihitung gagal. */
export function readResult(exitCode, output) {
  const count = (label) => Number(output.match(new RegExp(`^ℹ ${label} (\\d+)`, "m"))?.[1] ?? 0);
  const pass = count("pass"), fail = count("fail"), skipped = count("skipped");
  return { ok: exitCode === 0 && pass > 0 && fail === 0 && skipped === 0, pass, fail, skipped };
}

function baseUrls(ports) {
  const urls = {};
  if (ports.has("55433")) {
    const file = new URL(".env.local", root);
    const raw = existsSync(file) ? readFileSync(file, "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1].replace(/["'\r]/g, "").trim() : undefined;
    if (!raw) throw new Error("DATABASE_URL lokal tidak ada di .env.local.");
    urls["55433"] = assertLocal(raw, "55433");
  }
  if (ports.has("55434")) {
    let settings;
    try {
      settings = execFileSync("docker", ["inspect", CREDIT_CONTAINER, "--format", "{{.State.Running}}{{range .Config.Env}}{{println}}{{.}}{{end}}"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n");
    } catch { throw new Error(`Container ${CREDIT_CONTAINER} tidak ditemukan. Pastikan Docker Desktop berjalan.`); }
    if (settings[0].trim() !== "true") throw new Error(`Container ${CREDIT_CONTAINER} mati. Jalankan: docker start ${CREDIT_CONTAINER}`);
    const read = (key) => settings.find((line) => line.startsWith(`${key}=`))?.slice(key.length + 1).trim() ?? "";
    const url = new URL("postgres://127.0.0.1:55434");
    url.username = read("POSTGRES_USER");
    url.password = read("POSTGRES_PASSWORD");
    urls["55434"] = assertLocal(url.href, "55434");
  }
  return urls;
}

function runSuite(suite, base, env) {
  const url = new URL(base);
  url.pathname = `/${suite.database}`;
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--conditions=react-server", "--test", "--test-reporter=spec", `tests/${suite.name}-db.test.mjs`],
      { cwd: fileURLToPath(root), env: { ...env, DATABASE_URL: url.href, [suite.confirm]: suite.database }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const timer = setTimeout(() => { output += "\nMelebihi batas waktu.\n"; child.kill(); }, SUITE_TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      const result = readResult(code, output);
      console.log(`${result.ok ? "LOLOS" : "GAGAL"}  ${suite.name.padEnd(22)} ${result.pass} lolos, ${result.fail} gagal, ${result.skipped} dilewati (${Math.round((Date.now() - started) / 1000)} dtk)`);
      resolve({ suite, output, ...result });
    });
  });
}

async function main(requested) {
  const missing = unregisteredDatabaseTests(readdirSync(new URL("tests/", root)));
  if (missing.length) throw new Error(`Belum terdaftar di scripts/test-db-all.mjs: ${missing.join(", ")}`);
  const unknown = requested.filter((name) => !databaseSuites.some((suite) => suite.name === name));
  if (unknown.length) throw new Error(`Suite tidak dikenal: ${unknown.join(", ")}`);
  const queue = databaseSuites.filter((suite) => !requested.length || requested.includes(suite.name));
  const urls = baseUrls(new Set(queue.map((suite) => suite.port))), env = cleanEnvironment(process.env), results = [];
  await Promise.all(Array.from({ length: PARALLEL_SUITES }, async () => {
    for (let suite = queue.shift(); suite; suite = queue.shift()) results.push(await runSuite(suite, urls[suite.port], env));
  }));
  const failed = results.filter((result) => !result.ok);
  for (const result of failed) console.error(`\n--- ${result.suite.name} ---\n${result.output.split("\n").slice(-60).join("\n")}`);
  console.log(`\n${results.length - failed.length} dari ${results.length} suite lolos, ${results.reduce((sum, result) => sum + result.pass, 0)} tes.`);
  process.exitCode = failed.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
