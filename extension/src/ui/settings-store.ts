import { DEFAULT_SERVER_ENDPOINT, type ServerEndpoint } from "../shared/server-endpoint.ts";
import { classifyServerUrl } from "./endpoint-classifier.ts";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";
export type PlaybackMode = "dub" | "sub";
export type SubtitleDisplayMode = "bilingual" | "translated";
export type TranslationSource = "google" | "youtube-vi" | "ai";
export type SubtitlePosition = "bottom" | "middle" | "top";
export type SubtitleFontPreset = "default" | "system-sans" | "serif" | "mono" | "rounded";
export type SubtitleFontWeight = "300" | "400" | "500" | "700";
export type SubtitleEdgeStyle = "none" | "shadow" | "outline" | "raised" | "depressed";
export type SubtitleLineOrder = "translated-first" | "original-first";

export interface SubtitleTextStyle {
  font: SubtitleFontPreset;
  size: number;
  color: string;
  weight: SubtitleFontWeight;
  edge: SubtitleEdgeStyle;
}

export interface SubtitleStyleConfig {
  position: SubtitlePosition;
  edgePct: number;
  translated: SubtitleTextStyle;
  originalSameAsTranslated: boolean;
  original: SubtitleTextStyle;
  lineOrder: SubtitleLineOrder;
  bgColor: string;
  bgOpacity: number;
}

export interface ServerPairing {
  origin: string;
  token: string;
}

export interface AiTranslationConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
}

export interface VoiceOption {
  id: string;
  label: string;
}

export interface DubFlowSettings {
  theme: ThemeChoice;
  playbackMode: PlaybackMode;
  voice: string;
  originalVolume: number;
  dubVolume: number;
  bgAudioEnabled: boolean;
  subtitleMode: SubtitleDisplayMode;
  translationSource: TranslationSource;
  serverUrl: string | null;
  pairing: ServerPairing | null;
  ai: AiTranslationConfig;
  cacheLimitGb: number;
  subtitleStyle: SubtitleStyleConfig;
}

export type DubFlowSettingsPatch = Partial<DubFlowSettings>;

export interface SettingsStorage {
  getItem(key: string): Promise<unknown>;
  setItem(key: string, value: unknown): Promise<void>;
}

export interface StorageEventLike {
  key: string | null;
  newValue: string | null;
}

export interface StorageWindowLike {
  addEventListener(type: "storage", listener: (event: StorageEventLike) => void): void;
  removeEventListener(type: "storage", listener: (event: StorageEventLike) => void): void;
}

export interface SubscribeSettingsOptions {
  win?: Window | StorageWindowLike | null;
}

export const SETTINGS_STORAGE_KEY = "dubflow.settings.v1";

export const SAMPLE_VOICES: readonly VoiceOption[] = [
  { id: "ngoc-anh", label: "Ngọc Anh · Nữ · miền Bắc (mẫu)" },
  { id: "minh-quan", label: "Minh Quân · Nam · miền Bắc" },
  { id: "thao-vy", label: "Thảo Vy · Nữ · miền Nam" },
  { id: "gia-bao", label: "Gia Bảo · Nam · miền Nam" },
  { id: "phuong-linh", label: "Phương Linh · Nữ · miền Trung" },
];

export function createDefaultSubtitleStyle(): SubtitleStyleConfig {
  return {
    position: "bottom",
    edgePct: 10,
    translated: {
      font: "default",
      size: 100,
      color: "#FFFFFF",
      weight: "400",
      edge: "none",
    },
    originalSameAsTranslated: false,
    original: {
      font: "default",
      size: 100,
      color: "#D1D5DB",
      weight: "400",
      edge: "shadow",
    },
    lineOrder: "translated-first",
    bgColor: "#000000",
    bgOpacity: 75,
  };
}

export function createDefaultSettings(): DubFlowSettings {
  return {
    theme: "system",
    playbackMode: "dub",
    voice: SAMPLE_VOICES[0]!.id,
    originalVolume: 0,
    dubVolume: 100,
    bgAudioEnabled: true,
    subtitleMode: "bilingual",
    translationSource: "google",
    serverUrl: null,
    pairing: null,
    ai: {
      apiUrl: "",
      apiKey: "",
      model: "",
    },
    cacheLimitGb: 5,
    subtitleStyle: createDefaultSubtitleStyle(),
  };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallback;
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? (value as T) : fallback;
}

function normalizeTextStyle(raw: unknown, fallback: SubtitleTextStyle): SubtitleTextStyle {
  if (typeof raw !== "object" || raw === null) {
    return { ...fallback };
  }
  const record = raw as Record<string, unknown>;
  return {
    font: pickEnum(record.font, ["default", "system-sans", "serif", "mono", "rounded"] as const, fallback.font),
    size: Math.round(clampNumber(record.size, fallback.size, 50, 200)),
    color: normalizeHexColor(record.color, fallback.color),
    weight: pickEnum(record.weight, ["300", "400", "500", "700"] as const, fallback.weight),
    edge: pickEnum(record.edge, ["none", "shadow", "outline", "raised", "depressed"] as const, fallback.edge),
  };
}

export function normalizeSubtitleStyle(raw: unknown): SubtitleStyleConfig {
  const defaults = createDefaultSubtitleStyle();
  if (typeof raw !== "object" || raw === null) {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  return {
    position: pickEnum(record.position, ["bottom", "middle", "top"] as const, defaults.position),
    edgePct: Math.round(clampNumber(record.edgePct, defaults.edgePct, 0, 30)),
    translated: normalizeTextStyle(record.translated, defaults.translated),
    originalSameAsTranslated:
      typeof record.originalSameAsTranslated === "boolean"
        ? record.originalSameAsTranslated
        : defaults.originalSameAsTranslated,
    original: normalizeTextStyle(record.original, defaults.original),
    lineOrder: pickEnum(record.lineOrder, ["translated-first", "original-first"] as const, defaults.lineOrder),
    bgColor: normalizeHexColor(record.bgColor, defaults.bgColor),
    bgOpacity: Math.round(clampNumber(record.bgOpacity, defaults.bgOpacity, 0, 100)),
  };
}

export function normalizeSettings(raw: unknown): DubFlowSettings {
  const defaults = createDefaultSettings();
  if (typeof raw !== "object" || raw === null) {
    return defaults;
  }
  const record = raw as Record<string, unknown>;

  let pairing: ServerPairing | null = null;
  if (typeof record.pairing === "object" && record.pairing !== null) {
    const p = record.pairing as Record<string, unknown>;
    if (typeof p.origin === "string" && p.origin.length > 0 && typeof p.token === "string" && p.token.length > 0) {
      pairing = { origin: p.origin, token: p.token };
    }
  }

  let ai: AiTranslationConfig = { ...defaults.ai };
  if (typeof record.ai === "object" && record.ai !== null) {
    const a = record.ai as Record<string, unknown>;
    ai = {
      apiUrl: typeof a.apiUrl === "string" ? a.apiUrl.trim() : "",
      apiKey: typeof a.apiKey === "string" ? a.apiKey.trim() : "",
      model: typeof a.model === "string" ? a.model.trim() : "",
    };
  }

  const serverUrl =
    typeof record.serverUrl === "string" && record.serverUrl.trim().length > 0 ? record.serverUrl.trim() : null;

  return {
    theme: pickEnum(record.theme, ["light", "dark", "system"] as const, defaults.theme),
    playbackMode: pickEnum(record.playbackMode, ["dub", "sub"] as const, defaults.playbackMode),
    voice: typeof record.voice === "string" && record.voice.trim().length > 0 ? record.voice.trim() : defaults.voice,
    originalVolume: Math.round(clampNumber(record.originalVolume, defaults.originalVolume, 0, 100)),
    dubVolume: Math.round(clampNumber(record.dubVolume, defaults.dubVolume, 0, 100)),
    bgAudioEnabled: typeof record.bgAudioEnabled === "boolean" ? record.bgAudioEnabled : defaults.bgAudioEnabled,
    subtitleMode: pickEnum(record.subtitleMode, ["bilingual", "translated"] as const, defaults.subtitleMode),
    translationSource: pickEnum(
      record.translationSource,
      ["google", "youtube-vi", "ai"] as const,
      defaults.translationSource,
    ),
    serverUrl,
    pairing,
    ai,
    cacheLimitGb: Math.round(clampNumber(record.cacheLimitGb, defaults.cacheLimitGb, 1, 100)),
    subtitleStyle: normalizeSubtitleStyle(record.subtitleStyle),
  };
}

export function createBrowserSettingsStorage(): SettingsStorage {
  const chromeStorage =
    typeof chrome !== "undefined" && chrome.storage && chrome.storage.local ? chrome.storage.local : null;

  if (chromeStorage) {
    return {
      async getItem(key: string): Promise<unknown> {
        const result = await chromeStorage.get(key);
        return result[key];
      },
      async setItem(key: string, value: unknown): Promise<void> {
        await chromeStorage.set({ [key]: value });
      },
    };
  }

  return {
    async getItem(key: string): Promise<unknown> {
      try {
        const raw = globalThis.localStorage?.getItem(key);
        return raw ? (JSON.parse(raw) as unknown) : undefined;
      } catch {
        return undefined;
      }
    },
    async setItem(key: string, value: unknown): Promise<void> {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    },
  };
}

const storageWriteQueues = new WeakMap<SettingsStorage, Promise<void>>();
let defaultStorageWriteQueue: Promise<void> = Promise.resolve();

function enqueueStorageWrite<T>(storage: SettingsStorage | undefined, task: () => Promise<T>): Promise<T> {
  if (storage) {
    const prev = storageWriteQueues.get(storage) ?? Promise.resolve();
    const result = prev.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    storageWriteQueues.set(storage, tail);
    return result;
  }
  const prev = defaultStorageWriteQueue;
  const result = prev.then(task, task);
  defaultStorageWriteQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export async function loadSettings(storage: SettingsStorage = createBrowserSettingsStorage()): Promise<DubFlowSettings> {
  try {
    const raw = await storage.getItem(SETTINGS_STORAGE_KEY);
    return normalizeSettings(raw);
  } catch {
    return createDefaultSettings();
  }
}

export async function saveSettings(
  settings: DubFlowSettings,
  storage?: SettingsStorage,
): Promise<DubFlowSettings> {
  return enqueueStorageWrite(storage, async () => {
    const resolvedStorage = storage ?? createBrowserSettingsStorage();
    const normalized = normalizeSettings(settings);
    await resolvedStorage.setItem(SETTINGS_STORAGE_KEY, normalized);
    return normalized;
  });
}

export async function updateSettings(
  mutator: (current: DubFlowSettings) => DubFlowSettings,
  storage?: SettingsStorage,
): Promise<DubFlowSettings> {
  return enqueueStorageWrite(storage, async () => {
    const resolvedStorage = storage ?? createBrowserSettingsStorage();
    const raw = await resolvedStorage.getItem(SETTINGS_STORAGE_KEY);
    const current = normalizeSettings(raw);
    const next = normalizeSettings(mutator(current));
    await resolvedStorage.setItem(SETTINGS_STORAGE_KEY, next);
    return next;
  });
}

export async function patchSettings(
  patch: DubFlowSettingsPatch,
  storage?: SettingsStorage,
): Promise<DubFlowSettings> {
  return updateSettings((current) => {
    const merged: Record<string, unknown> = { ...current };
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) {
        merged[key] = value;
      }
    }
    return normalizeSettings(merged);
  }, storage);
}

export function subscribeSettings(
  listener: (next: DubFlowSettings) => void,
  options?: SubscribeSettingsOptions,
): () => void {
  const cleanups: Array<() => void> = [];

  const chromeOnChanged =
    typeof chrome !== "undefined" &&
    chrome.storage &&
    chrome.storage.onChanged &&
    typeof chrome.storage.onChanged.addListener === "function"
      ? chrome.storage.onChanged
      : null;

  if (chromeOnChanged) {
    const handleChromeChange = (changes: Record<string, chrome.storage.StorageChange>, areaName: string): void => {
      if (areaName !== "local") {
        return;
      }
      const entry = changes[SETTINGS_STORAGE_KEY];
      if (!entry) {
        return;
      }
      listener(normalizeSettings(entry.newValue));
    };
    chromeOnChanged.addListener(handleChromeChange);
    cleanups.push(() => {
      if (typeof chromeOnChanged.removeListener === "function") {
        chromeOnChanged.removeListener(handleChromeChange);
      }
    });
  }

  const targetWin =
    options && "win" in options
      ? (options.win ?? null)
      : typeof window !== "undefined"
        ? window
        : null;

  if (targetWin && typeof targetWin.addEventListener === "function") {
    const handleWindowStorage = (event: StorageEventLike): void => {
      if (event.key !== null && event.key !== SETTINGS_STORAGE_KEY) {
        return;
      }
      if (event.newValue === null) {
        listener(createDefaultSettings());
        return;
      }
      try {
        listener(normalizeSettings(JSON.parse(event.newValue) as unknown));
      } catch {
        listener(createDefaultSettings());
      }
    };
    (targetWin as StorageWindowLike).addEventListener("storage", handleWindowStorage);
    cleanups.push(() => {
      if (typeof targetWin.removeEventListener === "function") {
        (targetWin as StorageWindowLike).removeEventListener("storage", handleWindowStorage);
      }
    });
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}

export function resolveEffectiveEndpoint(settings: DubFlowSettings): ServerEndpoint {
  const candidate = settings.serverUrl ?? DEFAULT_SERVER_ENDPOINT.url;
  const classified = classifyServerUrl(candidate);
  if (classified.ok) {
    return classified.endpoint;
  }
  const fallback = classifyServerUrl(DEFAULT_SERVER_ENDPOINT.url);
  return fallback.ok ? fallback.endpoint : DEFAULT_SERVER_ENDPOINT;
}

export function getPairingTokenForOrigin(settings: DubFlowSettings, origin: string): string | null {
  if (!settings.pairing) {
    return null;
  }
  if (settings.pairing.origin !== origin) {
    return null;
  }
  return settings.pairing.token.length > 0 ? settings.pairing.token : null;
}

export function isAiConfigured(ai: AiTranslationConfig): boolean {
  return ai.apiUrl.trim().length > 0 && ai.apiKey.trim().length > 0 && ai.model.trim().length > 0;
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === "system") {
    return prefersDark ? "dark" : "light";
  }
  return choice;
}

export function applyDocumentTheme(doc: Document, choice: ThemeChoice): ResolvedTheme {
  let prefersDark: boolean;
  try {
    prefersDark = doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  } catch {
    prefersDark = false;
  }
  const resolved = resolveTheme(choice, prefersDark);
  doc.documentElement.setAttribute("data-theme", resolved);
  return resolved;
}

export function watchSystemTheme(doc: Document, getChoice: () => ThemeChoice, onApply?: (theme: ResolvedTheme) => void): () => void {
  const media = doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
  if (!media) {
    return () => undefined;
  }
  const handler = () => {
    const resolved = applyDocumentTheme(doc, getChoice());
    onApply?.(resolved);
  };
  media.addEventListener("change", handler);
  return () => media.removeEventListener("change", handler);
}

export function openExtensionPage(pageFile: string, hash = ""): void {
  const suffix = hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
  if (typeof chrome !== "undefined") {
    if (pageFile === "settings.html" && !suffix && typeof chrome.runtime?.openOptionsPage === "function") {
      chrome.runtime.openOptionsPage();
      return;
    }
    if (typeof chrome.runtime?.getURL === "function") {
      const targetUrl = `${chrome.runtime.getURL(`dist/${pageFile}`)}${suffix}`;
      if (typeof chrome.tabs?.create === "function") {
        void chrome.tabs.create({ url: targetUrl });
        return;
      }
      if (typeof window !== "undefined") {
        window.open(targetUrl, "_blank", "noopener");
        return;
      }
    }
  }
  if (typeof window !== "undefined") {
    window.open(`./${pageFile}${suffix}`, "_blank", "noopener");
  }
}
