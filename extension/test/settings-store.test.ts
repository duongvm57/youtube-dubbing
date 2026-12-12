import assert from "node:assert/strict";
import test from "node:test";
import { classifyServerUrl, validateBearerToken } from "../src/ui/endpoint-classifier.ts";
import {
  createDefaultSettings,
  getPairingTokenForOrigin,
  getSettingsFieldStorageKey,
  isAiConfigured,
  loadSettings,
  normalizeSettings,
  patchSettings,
  resolveEffectiveEndpoint,
  resolveTheme,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  SETTINGS_WRITE_LOCK_NAME,
  subscribeSettings,
  updateSettings,
  type DubFlowSettings,
  type SettingsStorage,
  type StorageEventLike,
  type StorageWindowLike,
} from "../src/ui/settings-store.ts";

function createMemoryStorage(backing = new Map<string, unknown>()): SettingsStorage {
  return {
    async getItem(key: string): Promise<unknown> {
      const value = backing.get(key);
      return value === undefined ? undefined : structuredClone(value);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      backing.set(key, structuredClone(value));
    },
    async getItems(keys: readonly string[]): Promise<Record<string, unknown>> {
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (backing.has(key)) {
          out[key] = structuredClone(backing.get(key));
        }
      }
      return out;
    },
    async setItems(entries: Readonly<Record<string, unknown>>): Promise<void> {
      for (const [key, value] of Object.entries(entries)) {
        backing.set(key, structuredClone(value));
      }
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function flushAsync(): Promise<void> {
  await delay(10);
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

test("patch_settings_across_independent_contexts_never_overwrites_other_fields", async () => {
  const sharedBacking = new Map<string, unknown>();
  const writtenKeysA: string[] = [];
  const writtenKeysB: string[] = [];

  const createDelayedContextWrapper = (
    recordedWrites: string[],
    readDelayMs: number,
    writeDelayMs: number,
  ): SettingsStorage => ({
    async getItem(key: string): Promise<unknown> {
      await delay(readDelayMs);
      const value = sharedBacking.get(key);
      return value === undefined ? undefined : structuredClone(value);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      await delay(writeDelayMs);
      recordedWrites.push(key);
      sharedBacking.set(key, structuredClone(value));
    },
    async getItems(keys: readonly string[]): Promise<Record<string, unknown>> {
      await delay(readDelayMs);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (sharedBacking.has(key)) {
          out[key] = structuredClone(sharedBacking.get(key));
        }
      }
      return out;
    },
    async setItems(entries: Readonly<Record<string, unknown>>): Promise<void> {
      await delay(writeDelayMs);
      for (const [key, value] of Object.entries(entries)) {
        recordedWrites.push(key);
        sharedBacking.set(key, structuredClone(value));
      }
    },
  });

  // Two completely independent wrappers sharing only the backing store (no shared WeakMap/queue)
  const wrapperA = createDelayedContextWrapper(writtenKeysA, 25, 10);
  const wrapperB = createDelayedContextWrapper(writtenKeysB, 25, 10);

  await saveSettings(createDefaultSettings(), wrapperA);
  writtenKeysA.length = 0;

  await Promise.all([
    patchSettings({ voice: "minh-quan", originalVolume: 25 }, wrapperA),
    patchSettings({ theme: "dark", cacheLimitGb: 18 }, wrapperB),
  ]);

  assert.deepEqual(writtenKeysA.sort(), [
    getSettingsFieldStorageKey("originalVolume"),
    getSettingsFieldStorageKey("voice"),
  ]);
  assert.deepEqual(writtenKeysB.sort(), [
    getSettingsFieldStorageKey("cacheLimitGb"),
    getSettingsFieldStorageKey("theme"),
  ]);

  const finalSettings = await loadSettings(wrapperA);
  assert.equal(finalSettings.voice, "minh-quan");
  assert.equal(finalSettings.originalVolume, 25);
  assert.equal(finalSettings.theme, "dark");
  assert.equal(finalSettings.cacheLimitGb, 18);

  // Also verify legacy getItem/setItem-only independent wrappers with overlapping reads before writes
  const legacyBacking = new Map<string, unknown>();
  const legacyWrapperA: SettingsStorage = {
    async getItem(key: string): Promise<unknown> {
      await delay(20);
      return legacyBacking.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      await delay(10);
      legacyBacking.set(key, structuredClone(value));
    },
  };
  const legacyWrapperB: SettingsStorage = {
    async getItem(key: string): Promise<unknown> {
      await delay(20);
      return legacyBacking.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      await delay(10);
      legacyBacking.set(key, structuredClone(value));
    },
  };

  await Promise.all([
    patchSettings({ voice: "minh-quan", originalVolume: 25 }, legacyWrapperA),
    patchSettings({ theme: "dark", cacheLimitGb: 18 }, legacyWrapperB),
  ]);

  const legacyFinal = await loadSettings(legacyWrapperB);
  assert.equal(legacyFinal.voice, "minh-quan");
  assert.equal(legacyFinal.originalVolume, 25);
  assert.equal(legacyFinal.theme, "dark");
  assert.equal(legacyFinal.cacheLimitGb, 18);
});

test("update_settings_preserves_concurrent_changes_across_contexts_with_per_field_writes_and_web_locks", async () => {
  // 1. Overlapping reads before writes on different fields when navigator.locks is unavailable
  const sharedBacking = new Map<string, unknown>();
  const eventLog: string[] = [];
  let readsArrived = 0;
  let releaseReads: (() => void) | null = null;
  const bothReadsReady = new Promise<void>((resolve) => {
    releaseReads = resolve;
  });

  const makeBarrierWrapper = (tag: string): SettingsStorage => ({
    async getItem(key: string): Promise<unknown> {
      return sharedBacking.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      sharedBacking.set(key, structuredClone(value));
    },
    async getItems(keys: readonly string[]): Promise<Record<string, unknown>> {
      eventLog.push(`read-start:${tag}`);
      readsArrived += 1;
      if (readsArrived === 2 && releaseReads) {
        releaseReads();
      }
      await bothReadsReady;
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (sharedBacking.has(key)) {
          out[key] = structuredClone(sharedBacking.get(key));
        }
      }
      eventLog.push(`read-end:${tag}`);
      return out;
    },
    async setItems(entries: Readonly<Record<string, unknown>>): Promise<void> {
      eventLog.push(`write:${tag}`);
      for (const [key, value] of Object.entries(entries)) {
        sharedBacking.set(key, structuredClone(value));
      }
    },
  });

  const wrapperA = makeBarrierWrapper("A");
  const wrapperB = makeBarrierWrapper("B");

  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: {},
    configurable: true,
    writable: true,
  });

  try {
    await Promise.all([
      updateSettings((cur) => ({ ...cur, voice: "minh-quan", originalVolume: 25 }), wrapperA),
      updateSettings((cur) => ({ ...cur, theme: "dark", cacheLimitGb: 18 }), wrapperB),
    ]);
  } finally {
    if (origNavDesc) {
      Object.defineProperty(globalThis, "navigator", origNavDesc);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }

  const firstWriteIndex = eventLog.findIndex((entry) => entry.startsWith("write:"));
  let lastReadEndIndex = -1;
  for (let i = 0; i < eventLog.length; i += 1) {
    if (eventLog[i]?.startsWith("read-end:")) {
      lastReadEndIndex = i;
    }
  }
  assert.ok(lastReadEndIndex >= 0 && firstWriteIndex > lastReadEndIndex, `expected both reads to complete before writes: ${eventLog.join(", ")}`);

  const afterDisjointUpdates = await loadSettings(createMemoryStorage(sharedBacking));
  assert.equal(afterDisjointUpdates.voice, "minh-quan");
  assert.equal(afterDisjointUpdates.originalVolume, 25);
  assert.equal(afterDisjointUpdates.theme, "dark");
  assert.equal(afterDisjointUpdates.cacheLimitGb, 18);

  // 2. Concurrent read-modify-write on the SAME nested field (subtitleStyle) serialized via navigator.locks
  const lockBacking = new Map<string, unknown>();
  const lockWrapperA: SettingsStorage = {
    async getItem(key: string): Promise<unknown> {
      return lockBacking.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      lockBacking.set(key, structuredClone(value));
    },
    async getItems(keys: readonly string[]): Promise<Record<string, unknown>> {
      await delay(15);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (lockBacking.has(key)) {
          out[key] = structuredClone(lockBacking.get(key));
        }
      }
      return out;
    },
    async setItems(entries: Readonly<Record<string, unknown>>): Promise<void> {
      await delay(10);
      for (const [key, value] of Object.entries(entries)) {
        lockBacking.set(key, structuredClone(value));
      }
    },
  };
  const lockWrapperB: SettingsStorage = {
    async getItem(key: string): Promise<unknown> {
      return lockBacking.get(key);
    },
    async setItem(key: string, value: unknown): Promise<void> {
      lockBacking.set(key, structuredClone(value));
    },
    async getItems(keys: readonly string[]): Promise<Record<string, unknown>> {
      await delay(15);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (lockBacking.has(key)) {
          out[key] = structuredClone(lockBacking.get(key));
        }
      }
      return out;
    },
    async setItems(entries: Readonly<Record<string, unknown>>): Promise<void> {
      await delay(10);
      for (const [key, value] of Object.entries(entries)) {
        lockBacking.set(key, structuredClone(value));
      }
    },
  };

  const lockNames: string[] = [];
  let lockChain: Promise<void> = Promise.resolve();
  const mockLocks = {
    request<T>(name: string, callback: () => Promise<T> | T): Promise<T> {
      lockNames.push(name);
      const prev = lockChain;
      const run = prev.then(() => callback());
      lockChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };

  const navDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: { locks: mockLocks },
    configurable: true,
    writable: true,
  });

  try {
    await Promise.all([
      updateSettings(
        (cur) => ({
          ...cur,
          subtitleStyle: { ...cur.subtitleStyle, position: "top" },
        }),
        lockWrapperA,
      ),
      updateSettings(
        (cur) => ({
          ...cur,
          subtitleStyle: { ...cur.subtitleStyle, bgOpacity: 40 },
        }),
        lockWrapperB,
      ),
    ]);

    assert.deepEqual(lockNames, [SETTINGS_WRITE_LOCK_NAME, SETTINGS_WRITE_LOCK_NAME]);
    const afterLockedUpdates = await loadSettings(createMemoryStorage(lockBacking));
    assert.equal(afterLockedUpdates.subtitleStyle.position, "top");
    assert.equal(afterLockedUpdates.subtitleStyle.bgOpacity, 40);
  } finally {
    if (navDesc) {
      Object.defineProperty(globalThis, "navigator", navDesc);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test("settings_store_reads_legacy_single_key_and_overrides_with_per_field_patches", async () => {
  const backing = new Map<string, unknown>([
    [
      SETTINGS_STORAGE_KEY,
      {
        theme: "dark",
        voice: "thao-vy",
        originalVolume: 40,
        serverUrl: "http://10.0.0.20:8765",
        pairing: { origin: "http://10.0.0.20:8765", token: "legacy-tok" },
        cacheLimitGb: 15,
      },
    ],
  ]);
  const storage = createMemoryStorage(backing);

  const initial = await loadSettings(storage);
  assert.equal(initial.theme, "dark");
  assert.equal(initial.voice, "thao-vy");
  assert.equal(initial.originalVolume, 40);
  assert.equal(initial.serverUrl, "http://10.0.0.20:8765");
  assert.deepEqual(initial.pairing, { origin: "http://10.0.0.20:8765", token: "legacy-tok" });
  assert.equal(initial.cacheLimitGb, 15);

  await patchSettings({ theme: "light", serverUrl: null, pairing: null }, storage);
  const afterPatch = await loadSettings(storage);
  assert.equal(afterPatch.theme, "light");
  assert.equal(afterPatch.serverUrl, null);
  assert.equal(afterPatch.pairing, null);
  assert.equal(afterPatch.voice, "thao-vy");
  assert.equal(afterPatch.originalVolume, 40);
  assert.equal(afterPatch.cacheLimitGb, 15);
});

test("subscribe_settings_receives_chrome_storage_and_window_storage_updates", async () => {
  // 1. Test window "storage" event fallback with per-field and legacy keys
  const backing = new Map<string, unknown>();
  const storage = createMemoryStorage(backing);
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
  const unsubWin = subscribeSettings((next) => winEvents.push(next), { win: mockWin, storage });
  assert.equal(windowListeners.size, 1);

  for (const listener of windowListeners) {
    listener({ key: "unrelated.key", newValue: JSON.stringify({ theme: "dark" }) });
  }
  await flushAsync();
  assert.equal(winEvents.length, 0);

  backing.set(getSettingsFieldStorageKey("theme"), "dark");
  backing.set(getSettingsFieldStorageKey("bgAudioEnabled"), false);
  for (const listener of windowListeners) {
    listener({
      key: getSettingsFieldStorageKey("theme"),
      newValue: JSON.stringify("dark"),
    });
  }
  await flushAsync();
  assert.equal(winEvents.length, 1);
  assert.equal(winEvents[0]?.theme, "dark");
  assert.equal(winEvents[0]?.bgAudioEnabled, false);

  backing.clear();
  for (const listener of windowListeners) {
    listener({ key: null, newValue: null });
  }
  await flushAsync();
  assert.equal(winEvents.length, 2);
  assert.equal(winEvents[1]?.theme, "system");
  assert.equal(winEvents[1]?.bgAudioEnabled, true);

  // Legacy key change also triggers notification
  backing.set(SETTINGS_STORAGE_KEY, { theme: "light", cacheLimitGb: 22 });
  for (const listener of windowListeners) {
    listener({
      key: SETTINGS_STORAGE_KEY,
      newValue: JSON.stringify({ theme: "light", cacheLimitGb: 22 }),
    });
  }
  await flushAsync();
  assert.equal(winEvents.length, 3);
  assert.equal(winEvents[2]?.theme, "light");
  assert.equal(winEvents[2]?.cacheLimitGb, 22);

  unsubWin();
  assert.equal(windowListeners.size, 0);

  // 2. Test chrome.storage.onChanged listener with chrome.storage.local backing
  type ChromeChangeListener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => void;
  const chromeListeners = new Set<ChromeChangeListener>();
  const chromeBacking = new Map<string, unknown>();
  const prevChrome = (globalThis as Record<string, unknown>).chrome;
  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: {
        async get(keys: string | string[]): Promise<Record<string, unknown>> {
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          for (const key of list) {
            if (chromeBacking.has(key)) {
              out[key] = structuredClone(chromeBacking.get(key));
            }
          }
          return out;
        },
        async set(entries: Record<string, unknown>): Promise<void> {
          for (const [key, value] of Object.entries(entries)) {
            chromeBacking.set(key, structuredClone(value));
          }
        },
      },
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
      listener({ [getSettingsFieldStorageKey("theme")]: { newValue: "light" } }, "sync");
      listener({ other: { newValue: { theme: "dark" } } }, "local");
    }
    await flushAsync();
    assert.equal(chromeEvents.length, 0);

    chromeBacking.set(getSettingsFieldStorageKey("theme"), "light");
    chromeBacking.set(getSettingsFieldStorageKey("cacheLimitGb"), 30);
    for (const listener of chromeListeners) {
      listener(
        {
          [getSettingsFieldStorageKey("theme")]: { newValue: "light" },
          [getSettingsFieldStorageKey("cacheLimitGb")]: { newValue: 30 },
        },
        "local",
      );
    }
    await flushAsync();

    assert.equal(chromeEvents.length, 1);
    assert.equal(chromeEvents[0]?.theme, "light");
    assert.equal(chromeEvents[0]?.cacheLimitGb, 30);

    // Legacy key change on chrome.storage.local also triggers notification
    chromeBacking.clear();
    chromeBacking.set(SETTINGS_STORAGE_KEY, { voice: "minh-quan", originalVolume: 15 });
    for (const listener of chromeListeners) {
      listener(
        {
          [SETTINGS_STORAGE_KEY]: {
            newValue: { voice: "minh-quan", originalVolume: 15 },
          },
        },
        "local",
      );
    }
    await flushAsync();

    assert.equal(chromeEvents.length, 2);
    assert.equal(chromeEvents[1]?.voice, "minh-quan");
    assert.equal(chromeEvents[1]?.originalVolume, 15);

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
