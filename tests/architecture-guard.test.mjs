// Penjaga arsitektur statis: memverifikasi batas layer UI, enkapsulasi fitur UI, keamanan route API,
// pendaftaran file tes di package.json, dan konsistensi istilah single-entry ledger pada dokumen aktif.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertLocal, cleanEnvironment, databaseSuites, readResult, unregisteredDatabaseTests } from "../scripts/test-db-all.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function walkFiles(dir, predicate) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate));
    } else if (!predicate || predicate(fullPath, entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

const IMPORT_SPECIFIER_RE =
  /(?:^|\r?\n)\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g;

function extractImports(source) {
  const specifiers = [];
  for (const match of source.matchAll(IMPORT_SPECIFIER_RE)) {
    specifiers.push(match[1] ?? match[2]);
  }
  return specifiers;
}

test("batas layer UI -> DB/Repository: src/components/** dilarang mengimpor lib/db atau lib/repositories", () => {
  const componentsRoot = path.join(ROOT, "src", "components");
  const files = walkFiles(componentsRoot, (_, name) => /\.(?:ts|tsx|js|jsx|mjs)$/.test(name));
  const violations = [];

  for (const file of files) {
    const relFile = toPosix(path.relative(ROOT, file));
    const source = fs.readFileSync(file, "utf8");
    for (const spec of extractImports(source)) {
      const isForbiddenAlias = /^@\/lib\/(?:db|repositories)(?:\/|$)/.test(spec);
      let isForbiddenRelative = false;
      if (spec.startsWith(".")) {
        const resolvedRel = toPosix(path.relative(ROOT, path.resolve(path.dirname(file), spec)));
        isForbiddenRelative = /^src\/lib\/(?:db|repositories)(?:\/|$)/.test(resolvedRel);
      }
      if (isForbiddenAlias || isForbiddenRelative) {
        violations.push(`${relFile} -> "${spec}"`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Komponen UI tidak boleh mengimpor DB/Repository langsung:\n${violations.join("\n")}`,
  );
});

// Allowlist sementara untuk impor lintas-fitur sah (kosong saat ini; jangan diperluas tanpa alasan eksplisit).
const CROSS_FEATURE_IMPORT_ALLOWLIST = new Set([]);

test("batas enkapsulasi antar-fitur UI: fitur tidak boleh mengimpor sub-file internal fitur lain", () => {
  const componentsRoot = path.join(ROOT, "src", "components");
  const featureDirs = new Set(
    fs
      .readdirSync(componentsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== "shared")
      .map((entry) => entry.name),
  );
  const files = walkFiles(componentsRoot, (_, name) => /\.(?:ts|tsx|js|jsx|mjs)$/.test(name));
  const violations = [];

  for (const file of files) {
    const relFromComponents = toPosix(path.relative(componentsRoot, file));
    const parts = relFromComponents.split("/");
    if (parts.length < 2) continue;
    const featureA = parts[0];
    const source = fs.readFileSync(file, "utf8");

    for (const spec of extractImports(source)) {
      let targetRel = null;
      if (spec.startsWith("@/components/")) {
        targetRel = spec.slice("@/components/".length);
      } else if (spec.startsWith(".")) {
        const resolvedAbs = path.resolve(path.dirname(file), spec);
        const relToComp = path.relative(componentsRoot, resolvedAbs);
        if (!relToComp.startsWith("..") && !path.isAbsolute(relToComp)) {
          targetRel = toPosix(relToComp);
        }
      }
      if (!targetRel) continue;

      const targetParts = targetRel.split("/");
      const featureB = targetParts[0];
      if (featureDirs.has(featureB) && featureB !== featureA) {
        const key = `${relFromComponents} -> ${targetRel}`;
        if (!CROSS_FEATURE_IMPORT_ALLOWLIST.has(key)) {
          violations.push(`src/components/${relFromComponents} -> "${spec}" (fitur ${featureB})`);
        }
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Impor internal lintas-fitur UI terdeteksi (gunakan entry/barrel di root src/components/ atau komponen shared):\n${violations.join("\n")}`,
  );
});

test("keamanan route API: seluruh route wajib memeriksa sesi pemilik kecuali 3 pengecualian eksplisit", () => {
  const apiRoot = path.join(ROOT, "src", "app", "api");
  const routeFiles = walkFiles(apiRoot, (_, name) => name === "route.ts")
    .map((file) => toPosix(path.relative(ROOT, file)))
    .sort();

  const HEALTH_ROUTE = "src/app/api/health/route.ts";
  const CRON_ROUTE = "src/app/api/cron/refresh-prices/route.ts";
  const SYNC_INGEST_ROUTE = "src/app/api/sync/ingest/route.ts";
  const AUTH_ROUTE = "src/app/api/auth/[operation]/route.ts";

  for (const requiredRoute of [HEALTH_ROUTE, CRON_ROUTE, SYNC_INGEST_ROUTE, AUTH_ROUTE]) {
    assert.ok(routeFiles.includes(requiredRoute), `Route pengecualian tidak ditemukan: ${requiredRoute}`);
  }

  const violations = [];
  for (const relFile of routeFiles) {
    const source = fs.readFileSync(path.join(ROOT, relFile), "utf8");
    if (relFile === HEALTH_ROUTE) {
      continue;
    }
    if (relFile === CRON_ROUTE) {
      if (!/\bcronAuthorization\s*\(/.test(source)) {
        violations.push(`${relFile}: wajib memanggil cronAuthorization`);
      }
      continue;
    }
    if (relFile === SYNC_INGEST_ROUTE) {
      if (!/\bsyncIngestAuthorization\s*\(/.test(source)) {
        violations.push(`${relFile}: wajib memanggil syncIngestAuthorization`);
      }
      continue;
    }
    if (relFile === AUTH_ROUTE) {
      if (!/\bassertRequestOrigin\s*\(/.test(source)) {
        violations.push(`${relFile}: wajib memanggil assertRequestOrigin`);
      }
      continue;
    }
    if (!/\bcurrentOwnerSession\s*\(/.test(source)) {
      violations.push(`${relFile}: wajib memanggil currentOwnerSession`);
    }
  }

  assert.deepEqual(violations, [], `Pelanggaran keamanan route API:\n${violations.join("\n")}`);
});

test("anti tes yatim: seluruh file tests/*.test.mjs terdaftar minimal di satu script package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const scripts = Object.values(pkg.scripts ?? {});
  const testFiles = fs
    .readdirSync(path.join(ROOT, "tests"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => entry.name)
    .sort();

  const orphans = [];
  for (const fileName of testFiles) {
    const token = `tests/${fileName}`;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(?:^|\\s|["'])${escaped}(?:$|\\s|["'])`);
    const registered = scripts.some((script) => pattern.test(script));
    if (!registered) {
      orphans.push(token);
    }
  }

  assert.deepEqual(
    orphans,
    [],
    `File tes belum terdaftar di script package.json:\n${orphans.join("\n")}`,
  );
});

test("test:db:all: setiap tes *-db terdaftar, memakai pemuat bersama, dan hanya boleh ke database lokal", () => {
  assert.deepEqual(unregisteredDatabaseTests(fs.readdirSync(path.join(ROOT, "tests"))), []);
  assert.deepEqual(unregisteredDatabaseTests(["baru-db.test.mjs"]), ["baru-db.test.mjs"]);
  for (const { name, confirm } of databaseSuites) {
    const source = fs.readFileSync(path.join(ROOT, "tests", `${name}-db.test.mjs`), "utf8");
    assert.ok(source.includes(confirm), `${name}: variabel konfirmasi ${confirm} tidak dipakai`);
    assert.match(source, /hostname, ?["']127\.0\.0\.1["']/, `${name}: wajib menolak alamat selain 127.0.0.1`);
    if (source.includes("registerHooks(")) assert.match(source, /resolveSource\(specifier, context\)/, `${name}: pakai tests/source-resolver.mjs`);
  }
  assert.equal(assertLocal("postgres://u:p@127.0.0.1:55433/x", "55433").port, "55433");
  for (const raw of ["postgres://u:p@ep-x.neon.tech:55433/x", "postgres://u:p@localhost:55433/x", "postgres://u:p@127.0.0.1:55435/x"]) {
    assert.throws(() => assertLocal(raw, "55433"), /harus 127\.0\.0\.1/);
  }
  assert.deepEqual(cleanEnvironment({ PATH: "x", DATABASE_URL: "x", POSTGRES_URL: "x", PGHOST: "x", MONETA_ORIGIN: "x", SYNC_INGEST_SECRET: "x" }), { PATH: "x" });
  const report = (pass, fail, skipped) => `ℹ pass ${pass}\nℹ fail ${fail}\nℹ skipped ${skipped}\n`;
  assert.equal(readResult(0, report(3, 0, 0)).ok, true);
  for (const [code, text] of [[0, report(0, 0, 1)], [0, report(3, 0, 1)], [1, report(3, 1, 0)], [0, ""]]) assert.equal(readResult(code, text).ok, false);
});

test("konsistensi istilah ledger: tidak ada kata double-entry di README.md, CONTEXT.md, atau docs/*.md aktif", () => {
  const docsDir = path.join(ROOT, "docs");
  const docFiles = [
    "README.md",
    "CONTEXT.md",
    ...fs
      .readdirSync(docsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => `docs/${entry.name}`)
      .sort(),
  ];

  const violations = [];
  for (const relFile of docFiles) {
    const lines = fs.readFileSync(path.join(ROOT, relFile), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!/double-entry/i.test(line)) return;
      if (relFile === "CONTEXT.md" && /Jangan menulis\s+"double-entry"/i.test(line)) return;
      violations.push(`${relFile}:${index + 1}: ${line.trim()}`);
    });
  }

  assert.deepEqual(
    violations,
    [],
    `Istilah "double-entry" dilarang di dokumen aktif (gunakan single-entry append-only ledger):\n${violations.join("\n")}`,
  );
});
