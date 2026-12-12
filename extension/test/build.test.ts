import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

test("build_outputs_all_manifest_entries", () => {
  const extensionRoot = new URL("../", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", extensionRoot), "utf8"));
  const entryPaths = [
    manifest.background.service_worker,
    ...(manifest.content_scripts as { js: string[] }[]).flatMap((entry) => entry.js),
  ] as string[];

  assert.deepEqual([...new Set(entryPaths)].sort(), ["dist/background.js", "dist/content.js", "dist/main-world.js"]);
  for (const entryPath of entryPaths) {
    assert.equal(existsSync(new URL(entryPath, extensionRoot)), true, `${entryPath} is missing`);
  }
});
