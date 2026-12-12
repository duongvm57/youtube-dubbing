import { copyFile } from "node:fs/promises";
import { URL } from "node:url";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({ options: { "out-dir": { type: "string" } } });
const outdir = resolve(values["out-dir"] ?? join(root, "dist"));

function resolveBuildServerUrl(raw) {
  if (!raw?.trim()) return "";
  const parsed = new URL(raw);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`DUBFLOW_SERVER_URL must use http: or https:, got ${parsed.protocol}`);
  }
  return parsed.origin;
}

await build({
  absWorkingDir: root,
  entryPoints: {
    background: "src/background/index.ts",
    content: "src/content/index.ts",
    "main-world": "src/main-world/index.ts",
    popup: "src/ui/popup.ts",
    settings: "src/ui/settings.ts",
    subtitles: "src/ui/subtitles.ts",
  },
  outdir,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  define: {
    __DUBFLOW_BUILD_SERVER_URL__: JSON.stringify(resolveBuildServerUrl(process.env.DUBFLOW_SERVER_URL)),
  },
});

const uiAssets = [
  "popup.html",
  "popup.css",
  "settings.html",
  "settings.css",
  "subtitles.html",
  "subtitles.css",
];

for (const file of uiAssets) {
  await copyFile(join(root, "src/ui", file), join(outdir, file));
}
