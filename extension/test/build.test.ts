import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const extensionRootUrl = new URL("../", import.meta.url);
const extensionRoot = fileURLToPath(extensionRootUrl);
const buildScript = join(extensionRoot, "scripts/build.mjs");

test("build_outputs_all_manifest_entries_and_popup_assets", () => {
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", extensionRootUrl), "utf8"));
  const entryPaths = [
    manifest.action.default_popup,
    manifest.background.service_worker,
    ...(manifest.content_scripts as { js: string[] }[]).flatMap((entry) => entry.js),
  ] as string[];

  assert.deepEqual(
    [...new Set(entryPaths)].sort(),
    ["dist/background.js", "dist/content.js", "dist/main-world.js", "dist/popup.html"],
  );
  for (const entryPath of [...entryPaths, "dist/popup.js", "dist/popup.css"]) {
    assert.equal(existsSync(new URL(entryPath, extensionRootUrl)), true, `${entryPath} is missing`);
  }

  const popupHtml = readFileSync(new URL("dist/popup.html", extensionRootUrl), "utf8");
  assert.ok(popupHtml.includes("./popup.css"));
  assert.ok(popupHtml.includes("./popup.js"));
  assert.equal(popupHtml.includes("127.0.0.1"), false, "popup.html must not hardcode server URL");

  const popupJs = readFileSync(new URL("dist/popup.js", extensionRootUrl), "utf8");
  assert.ok(popupJs.includes("http://127.0.0.1:8765"));
});

test("build_overrides_default_server_url_via_env_without_mutating_default_dist", () => {
  const tempOut = mkdtempSync(join(tmpdir(), "dubflow-build-override-"));
  try {
    const unrelated = join(tempOut, "keep.txt");
    writeFileSync(unrelated, "keep");
    execFileSync(process.execPath, [buildScript, "--out-dir", tempOut], {
      cwd: extensionRoot,
      env: {
        ...process.env,
        DUBFLOW_SERVER_URL: "http://127.0.0.1:19876/ignored-path",
      },
      stdio: "pipe",
    });

    assert.equal(readFileSync(unrelated, "utf8"), "keep");
    const popupJs = readFileSync(join(tempOut, "popup.js"), "utf8");
    const backgroundJs = readFileSync(join(tempOut, "background.js"), "utf8");
    const popupHtml = readFileSync(join(tempOut, "popup.html"), "utf8");

    assert.ok(popupJs.includes("http://127.0.0.1:19876"));
    assert.ok(backgroundJs.includes("http://127.0.0.1:19876"));
    assert.equal(popupHtml.includes("19876"), false);
  } finally {
    rmSync(tempOut, { recursive: true, force: true });
  }
});

test("build_rejects_invalid_server_url_override", () => {
  const tempOut = mkdtempSync(join(tmpdir(), "dubflow-build-invalid-"));
  try {
    assert.throws(() => {
      execFileSync(process.execPath, [buildScript, "--out-dir", tempOut], {
        cwd: extensionRoot,
        env: {
          ...process.env,
          DUBFLOW_SERVER_URL: "ftp://127.0.0.1:8765",
        },
        stdio: "pipe",
      });
    });
  } finally {
    rmSync(tempOut, { recursive: true, force: true });
  }
});
