import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("manifest_has_no_server_host_permissions", () => {
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
});

test("manifest_content_scripts_match_only_youtube", () => {
  const entries = manifest.content_scripts as { matches: string[] }[];
  assert.ok(entries.length > 0);
  for (const entry of entries) {
    for (const match of entry.matches) {
      const url = new URL(match.replace("*://", "https://").replace("/*", "/"));
      assert.ok(url.hostname === "www.youtube.com" || url.hostname.endsWith(".youtube.com"));
    }
  }
});

test("manifest_declares_popup_options_page_and_storage_permission", () => {
  assert.deepEqual(manifest.action, {
    default_title: "DubFlow",
    default_popup: "dist/popup.html",
  });
  assert.equal(manifest.options_page, "dist/settings.html");
  assert.equal(manifest.options_ui, undefined);
  assert.deepEqual(manifest.permissions, ["storage"]);
});
