import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

function typescriptFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...typescriptFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(path);
    }
  }
  return files;
}

test("content_and_main_world_do_not_import_background_or_call_network", () => {
  const testDirectory = fileURLToPath(new URL(".", import.meta.url));
  const roots = [join(testDirectory, "../src/content"), join(testDirectory, "../src/main-world")];
  const files = roots.flatMap((root) => typescriptFiles(root));
  assert.ok(files.length > 0);

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.includes("src/background"), false, `${file} imports src/background`);
    assert.equal(source.includes("../background"), false, `${file} imports ../background`);
    assert.equal(/\bfetch\s*\(/.test(source), false, `${file} calls fetch`);
    assert.equal(/\bXMLHttpRequest\b/.test(source), false, `${file} uses XMLHttpRequest`);
    assert.equal(/\bWebSocket\b/.test(source), false, `${file} uses WebSocket`);
  }
});
