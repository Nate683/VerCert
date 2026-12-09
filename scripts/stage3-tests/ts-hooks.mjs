// LOCAL TEST HELPER. Lets Node (22.18+/26, native TypeScript type stripping) import the app's pure TypeScript modules
// directly: resolves the "@/…" alias to <repo>/src and extensionless relative imports to .ts / .tsx. Nothing else.
//   node --import ./ts-hooks.mjs t-coa-unit.mjs
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";

export const REPO = "C:/Users/NateR/OneDrive/Desktop/VeriCert";
const SRC = `${REPO}/src/`;
const isFile = (p) => fs.existsSync(p) && fs.statSync(p).isFile();

registerHooks({
  resolve(specifier, context, next) {
    let target = null;
    if (specifier.startsWith("@/")) target = SRC + specifier.slice(2);
    else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:") && /\.(ts|tsx)$/.test(context.parentURL)) {
      target = fileURLToPath(new URL(specifier, context.parentURL));
    }
    if (target) {
      for (const ext of ["", ".ts", ".tsx", "/index.ts"]) if (isFile(target + ext)) return next(pathToFileURL(target + ext).href, context);
    }
    return next(specifier, context);
  },
});
