import { existsSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url);

/**
 * Resolves the app's extensionless imports ("@/lib/x", "./x", folders with index.ts) for tests that run TypeScript directly.
 * Returns null for anything Node resolves itself. Shared by every *-db test, so a new import style is taught in one place.
 */
export function resolveSource(specifier, context) {
  const isAlias = specifier.startsWith("@/");
  const isRelative = specifier.startsWith(".") && context.parentURL && !context.parentURL.includes("/node_modules/") && !/\.[a-z]+$/i.test(specifier);
  if (!isAlias && !isRelative) return null;
  const base = isAlias ? new URL(specifier.slice(2), SRC) : new URL(specifier, context.parentURL);
  const extension = [".ts", ".tsx", "/index.ts"].find((ending) => existsSync(new URL(base.href + ending)));
  return base.href + (extension ?? ".ts");
}
