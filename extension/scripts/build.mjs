import { copyFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { URL, fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const EXTENSION_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

const SCRIPT_ENTRIES = [
  ["background", "src/background/index.ts", "background.js"],
  ["content", "src/content/index.ts", "content.js"],
  ["main-world", "src/main-world/index.ts", "main-world.js"],
  ["popup", "src/ui/popup.ts", "popup.js"],
];

const STATIC_ASSETS = [
  ["src/ui/popup.html", "popup.html"],
  ["src/ui/popup.css", "popup.css"],
];

export function resolveBuildServerUrl(raw) {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  const trimmed = String(raw).trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`DUBFLOW_SERVER_URL must use http: or https:, got ${parsed.protocol}`);
  }
  return parsed.origin;
}

export async function buildExtension(options = {}) {
  const outDir = resolve(options.outDir ?? join(EXTENSION_ROOT, "dist"));
  const serverUrl = resolveBuildServerUrl(
    options.serverUrl !== undefined ? options.serverUrl : process.env.DUBFLOW_SERVER_URL,
  );
  const silent = options.silent === true;

  await mkdir(outDir, { recursive: true });

  await Promise.all([
    ...SCRIPT_ENTRIES.map(([name, entryRelPath, outName]) => {
      const entryPoint = join(EXTENSION_ROOT, entryRelPath);
      const outfile = join(outDir, outName);
      return build({
        entryPoints: [entryPoint],
        outfile,
        bundle: true,
        format: "iife",
        platform: "browser",
        target: "chrome120",
        define: {
          __DUBFLOW_BUILD_SERVER_URL__: JSON.stringify(serverUrl ?? ""),
        },
        logLevel: "silent",
      }).then(() => {
        if (!silent) {
          console.log(`built ${name}: ${outName}`);
        }
      });
    }),
    ...STATIC_ASSETS.map(([srcRelPath, outName]) => {
      const srcPath = join(EXTENSION_ROOT, srcRelPath);
      const destPath = join(outDir, outName);
      return copyFile(srcPath, destPath).then(() => {
        if (!silent) {
          console.log(`copied asset: ${outName}`);
        }
      });
    }),
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const outDirFlagIndex = process.argv.indexOf("--out-dir");
  const cliOutDir = outDirFlagIndex !== -1 ? process.argv[outDirFlagIndex + 1] : undefined;
  await buildExtension({ outDir: cliOutDir });
}
