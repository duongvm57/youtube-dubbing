import { mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const entries = [
  ["background", "src/background/index.ts", "dist/background.js"],
  ["content", "src/content/index.ts", "dist/content.js"],
  ["main-world", "src/main-world/index.ts", "dist/main-world.js"],
];

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

await Promise.all(
  entries.map(([name, entryPoint, outfile]) =>
    build({
      entryPoints: [entryPoint],
      outfile,
      bundle: true,
      format: "iife",
      platform: "browser",
      target: "chrome120",
      logLevel: "silent",
    }).then(() => console.log(`built ${name}: ${outfile}`)),
  ),
);
