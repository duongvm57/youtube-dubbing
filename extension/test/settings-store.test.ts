import assert from "node:assert/strict";
import test from "node:test";
import { classifyServerUrl, validateBearerToken } from "../src/ui/endpoint-classifier.ts";
import {
  createDefaultSettings,
  getPairingTokenForOrigin,
  isAiConfigured,
  loadSettings,
  normalizeSettings,
  patchSettings,
  resolveEffectiveEndpoint,
  resolveTheme,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  subscribeSettings,
  type DubFlowSettings,
  type SettingsStorage,
  type StorageEventLike,
  type StorageWindowLike,
} from "../src/ui/settings-store.ts";

function createMemoryStorage(): SettingsStorage {
  const map = new Map<string, unknown>();
  return {
    async getItem(key: string): Promise<unknown> {
      return map.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      map.set(key, structuredClone(value));
    },
  };
}

test("classify_server_url_handles_local_private_tailscale_public_and_rejections", () => {
  const localCases = ["http://127.0.0.1:8765", "http://0x7f.1:8765", "http://localhost:8765"];
  for (const url of localCases) {
    const res = classifyServerUrl(url);
    assert.equal(res.ok, true, url);
    if (res.ok) {
      assert.equal(res.endpoint.kind, "local");
      assert.equal(res.httpWarning, null);
    }
  }

  const ipv6Loopback = classifyServerUrl("http://[::1]:8765");
  assert.equal(ipv6Loopback.ok, false);
  if (!ipv6Loopback.ok) {
    assert.match(ipv6Loopback.error, /127\.0\.0\.1:8765/);
  }

  const tailscaleHttp = [
    "http://100.64.0.10:8765",
    "http://myhost.tailnet-example.ts.net:8765",
    "http://myhost.tailnet-example.ts.net.:8765",
    "http://[fd7a:115c:a1e0::10]:8765",
  ];
  for (const url of tailscaleHttp) {
    const res = classifyServerUrl(url);
    assert.equal(res.ok, true, url);
    if (res.ok) {
      assert.equal(res.endpoint.kind, "private");
      assert.equal(res.isTailscale, true);
      assert.equal(res.httpWarning, null);
      assert.equal(res.endpoint.url.includes(".:"), false);
    }
  }

  const nonTailscalePrivateHttp = [
    "http://192.168.1.5:8765",
    "http://10.0.0.20:8765",
    "http://169.254.10.20:8765",
    "http://lap-330:8765",
    "http://nas.home.arpa:8765",
    "http://nas.lan:8765",
    "http://box.internal:8765",
    "http://[fd00::5]:8765",
    "http://[fe80::1]:8765",
  ];
  for (const url of nonTailscalePrivateHttp) {
    const res = classifyServerUrl(url);
    assert.equal(res.ok, true, url);
    if (res.ok) {
      assert.equal(res.endpoint.kind, "private");
      assert.equal(res.isTailscale, false);
      assert.ok(res.httpWarning && res.httpWarning.includes("dạng rõ"), url);
    }
  }

  const publicHttps = classifyServerUrl("https://dub.example.com/ignored");
  assert.equal(publicHttps.ok, true);
  if (publicHttps.ok) {
    assert.equal(publicHttps.endpoint.kind, "public");
    assert.equal(publicHttps.endpoint.url, "https://dub.example.com");
    assert.equal(publicHttps.httpWarning, null);
  }

  const rejectedPublicHttp = [
    "http://dub.example.com",
    "http://8.8.8.8",
    "http://172.32.0.1:8765",
    "http://[2001:db8::1]:8765",
  ];
  for (const url of rejectedPublicHttp) {
    const res = classifyServerUrl(url);
    assert.equal(res.ok, false, url);
    if (!res.ok) {
      assert.match(res.error, /HTTPS/);
    }
  }
});

test("validate_bearer_token_trims_and_rejects_non_ascii_characters", () => {
  assert.deepEqual(validateBearerToken("   "), { ok: true, token: "" });
  assert.deepEqual(validateBearerToken("  abc-123_XYZ  "), { ok: true, token: "abc-123_XYZ" });

  const withZwsp = validateBearerToken("abc\u200B123");
  assert.equal(withZwsp.ok, false);
  if (!withZwsp.ok) {
    assert.match(withZwsp.error, /ký tự lạ/);
  }

  const withEllipsis = validateBearerToken("abc…123");
  assert.equal(withEllipsis.ok, false);
});

test("settings_store_persists_normalizes_and_scopes_pairing_token_to_origin", async () => {
  const storage = createMemoryStorage();
  const initial = await loadSettings(storage);
  assert.deepEqual(initial, createDefaultSettings());

  const updated = {
    ...initial,
    theme: "dark" as const,
    playbackMode: "sub" as const,
    originalVolume: 25,
    dubVolume: 85,
    bgAudioEnabled: false,
    subtitleMode: "translated" as const,
    translationSource: "youtube-vi" as const,
    serverUrl: "http://192.168.1.5:8765",
    pairing: { origin: "http://192.168.1.5:8765", token: "tok-local-1" },
    ai: { apiUrl: "https://api.example.com/v1", apiKey: "key-demo", model: "gpt-4o-mini" },
    cacheLimitGb: 12,
  };
  await saveSettings(updated, storage);
  const reloaded = await loadSettings(storage);

  assert.equal(reloaded.theme, "dark");
  assert.equal(reloaded.playbackMode, "sub");
  assert.equal(reloaded.originalVolume, 25);
  assert.equal(reloaded.bgAudioEnabled, false);
  assert.equal(reloaded.translationSource, "youtube-vi");
  assert.equal(reloaded.cacheLimitGb, 12);
  assert.equal(isAiConfigured(reloaded.ai), true);
  assert.equal(getPairingTokenForOrigin(reloaded, "http://192.168.1.5:8765"), "tok-local-1");
  assert.equal(getPairingTokenForOrigin(reloaded, "https://dub.example.com"), null);

  const effective = resolveEffectiveEndpoint(reloaded);
  assert.deepEqual(effective, { url: "http://192.168.1.5:8765", kind: "private" });

  const clamped = normalizeSettings({ originalVolume: 999, cacheLimitGb: -5, theme: "bogus" });
  assert.equal(clamped.originalVolume, 100);
  assert.equal(clamped.cacheLimitGb, 1);
  assert.equal(clamped.theme, "system");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
});

test("patch_settings_interleaved_from_multiple_pages_preserves_other_fields_and_recovers_from_errors", async () => {
  const storage = createMemoryStorage();
  await saveSettings(createDefaultSettings(), storage);

  const [afterPopup, afterSettings, afterSubtitles] = await Promise.all([
    patchSettings({ playbackMode: "sub", originalVolume: 35, voice: "vieneu-01" }, storage),
    patchSettings(
      {
        theme: "dark",
        serverUrl: "http://10.0.0.20:8765",
        pairing: { origin: "http://10.0.0.20:8765", token: "owner-tok" },
        cacheLimitGb: 18,
      },
      storage,
    ),
    patchSettings(
      {
        subtitleMode: "translated",
        subtitleStyle: {
          ...createDefaultSettings().subtitleStyle,
          position: "top",
          bgOpacity: 40,
        },
      },
      storage,
    ),
  ]);

  assert.equal(afterPopup.playbackMode, "sub");
  assert.equal(afterSettings.theme, "dark");
  assert.equal(afterSubtitles.subtitleMode, "translated");

  const finalSettings = await loadSettings(storage);
  assert.equal(finalSettings.playbackMode, "sub");
  assert.equal(finalSettings.originalVolume, 35);
  assert.equal(finalSettings.voice, "vieneu-01");
  assert.equal(finalSettings.theme, "dark");
  assert.equal(finalSettings.serverUrl, "http://10.0.0.20:8765");
  assert.deepEqual(finalSettings.pairing, { origin: "http://10.0.0.20:8765", token: "owner-tok" });
  assert.equal(finalSettings.cacheLimitGb, 18);
  assert.equal(finalSettings.subtitleMode, "translated");
  assert.equal(finalSettings.subtitleStyle.position, "top");
  assert.equal(finalSettings.subtitleStyle.bgOpacity, 40);

  // Explicit null in patch clears serverUrl/pairing without wiping unrelated fields
  await patchSettings({ serverUrl: null, pairing: null }, storage);
  const afterResetServer = await loadSettings(storage);
  assert.equal(afterResetServer.serverUrl, null);
  assert.equal(afterResetServer.pairing, null);
  assert.equal(afterResetServer.theme, "dark");
  assert.equal(afterResetServer.originalVolume, 35);

  // Storage failure propagates error and does not poison subsequent writes
  let shouldFail = true;
  const flakyStorage: SettingsStorage = {
    getItem: (key) => storage.getItem(key),
    async setItem(key, value) {
      if (shouldFail) {
        throw new Error("QuotaExceeded");
      }
      await storage.setItem(key, value);
    },
  };
  await assert.rejects(() => patchSettings({ cacheLimitGb: 25 }, flakyStorage), /QuotaExceeded/);
  shouldFail = false;
  const recovered = await patchSettings({ cacheLimitGb: 25 }, flakyStorage);
  assert.equal(recovered.cacheLimitGb, 25);
});

test("subscribe_settings_receives_chrome_storage_and_window_storage_updates", () => {
  // 1. Test window "storage" event fallback
  const windowListeners = new Set<(event: StorageEventLike) => void>();
  const mockWin: StorageWindowLike = {
    addEventListener(_type, listener) {
      windowListeners.add(listener);
    },
    removeEventListener(_type, listener) {
      windowListeners.delete(listener);
    },
  };
  const winEvents: DubFlowSettings[] = [];
  const unsubWin = subscribeSettings((next) => winEvents.push(next), { win: mockWin });
  assert.equal(windowListeners.size, 1);

  for (const listener of windowListeners) {
    listener({ key: "unrelated.key", newValue: JSON.stringify({ theme: "dark" }) });
    listener({
      key: SETTINGS_STORAGE_KEY,
      newValue: JSON.stringify({ ...createDefaultSettings(), theme: "dark", bgAudioEnabled: false }),
    });
    listener({ key: SETTINGS_STORAGE_KEY, newValue: null });
  }
  assert.equal(winEvents.length, 2);
  assert.equal(winEvents[0]?.theme, "dark");
  assert.equal(winEvents[0]?.bgAudioEnabled, false);
  assert.equal(winEvents[1]?.theme, "system");

  unsubWin();
  assert.equal(windowListeners.size, 0);

  // 2. Test chrome.storage.onChanged listener
  type ChromeChangeListener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => void;
  const chromeListeners = new Set<ChromeChangeListener>();
  const prevChrome = (globalThis as Record<string, unknown>).chrome;
  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      onChanged: {
        addListener(fn: ChromeChangeListener) {
          chromeListeners.add(fn);
        },
        removeListener(fn: ChromeChangeListener) {
          chromeListeners.delete(fn);
        },
      },
    },
  };

  try {
    const chromeEvents: DubFlowSettings[] = [];
    const unsubChrome = subscribeSettings((next) => chromeEvents.push(next), { win: null });
    assert.equal(chromeListeners.size, 1);

    for (const listener of chromeListeners) {
      listener({ [SETTINGS_STORAGE_KEY]: { newValue: { theme: "light" } } }, "sync");
      listener({ other: { newValue: { theme: "dark" } } }, "local");
      listener(
        {
          [SETTINGS_STORAGE_KEY]: {
            newValue: { ...createDefaultSettings(), theme: "light", cacheLimitGb: 30 },
          },
        },
        "local",
      );
    }

    assert.equal(chromeEvents.length, 1);
    assert.equal(chromeEvents[0]?.theme, "light");
    assert.equal(chromeEvents[0]?.cacheLimitGb, 30);

    unsubChrome();
    assert.equal(chromeListeners.size, 0);
  } finally {
    if (prevChrome === undefined) {
      delete (globalThis as Record<string, unknown>).chrome;
    } else {
      (globalThis as Record<string, unknown>).chrome = prevChrome;
    }
  }
});
