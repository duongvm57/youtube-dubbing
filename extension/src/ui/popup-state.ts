import type { ServerHealth } from "../background/health.ts";
import type { ServerEndpoint } from "../shared/server-endpoint.ts";
import {
  SAMPLE_VOICES,
  type DubFlowSettings,
  type PlaybackMode,
  type SubtitleDisplayMode,
  type TranslationSource,
  type VoiceOption,
} from "./settings-store.ts";

export type PopupHealthStatus = "checking" | "ready" | "loading" | "error";

export type SignalStageState = "idle" | "running" | "wait" | "error";

export interface PopupHealthView {
  status: PopupHealthStatus;
  statusText: string;
  detailText: string;
  endpointUrl: string;
  voiceStage: SignalStageState;
  serverVersion: string | null;
  ttsModel: string | null;
  authModes: string[] | null;
  retryDisabled: boolean;
}

export interface PopupFormDraft {
  playbackMode: PlaybackMode;
  voice: string;
  originalVolume: number;
  dubVolume: number;
  bgAudioEnabled: boolean;
  subtitleMode: SubtitleDisplayMode;
  translationSource: TranslationSource;
}

export type HealthFetcher = (endpoint: ServerEndpoint) => Promise<ServerHealth>;

function isValidServerHealth(value: unknown): value is ServerHealth {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.version === "string" &&
    (record.state === "loading" || record.state === "ready" || record.state === "error") &&
    typeof record.ttsModel === "string" &&
    (typeof record.sepModel === "string" || record.sepModel === null) &&
    typeof record.ytdlpVersion === "string" &&
    Array.isArray(record.authModes) &&
    record.authModes.every((mode) => typeof mode === "string")
  );
}

export function createCheckingView(endpoint: ServerEndpoint): PopupHealthView {
  return {
    status: "checking",
    statusText: "Đang kiểm tra…",
    detailText: "Đang gọi /v1/health để kiểm tra kết nối.",
    endpointUrl: endpoint.url,
    voiceStage: "wait",
    serverVersion: null,
    ttsModel: null,
    authModes: null,
    retryDisabled: true,
  };
}

export function createHealthResponseView(endpoint: ServerEndpoint, payload: unknown): PopupHealthView {
  if (!isValidServerHealth(payload)) {
    return {
      status: "error",
      statusText: "Phản hồi server không hợp lệ",
      detailText: "Endpoint /v1/health trả dữ liệu sai định dạng.",
      endpointUrl: endpoint.url,
      voiceStage: "error",
      serverVersion: null,
      ttsModel: null,
      authModes: null,
      retryDisabled: false,
    };
  }

  if (payload.state === "ready") {
    return {
      status: "ready",
      statusText: "Server: OK",
      detailText: `Sẵn sàng · phiên bản ${payload.version}`,
      endpointUrl: endpoint.url,
      voiceStage: "running",
      serverVersion: payload.version,
      ttsModel: payload.ttsModel,
      authModes: payload.authModes,
      retryDisabled: false,
    };
  }

  if (payload.state === "loading") {
    return {
      status: "loading",
      statusText: "Đang nạp model…",
      detailText: `Đang khởi tạo giọng đọc · phiên bản ${payload.version}`,
      endpointUrl: endpoint.url,
      voiceStage: "wait",
      serverVersion: payload.version,
      ttsModel: payload.ttsModel,
      authModes: payload.authModes,
      retryDisabled: false,
    };
  }

  return {
    status: "error",
    statusText: "Server báo lỗi",
    detailText: `Trạng thái từ /v1/health: error · phiên bản ${payload.version}`,
    endpointUrl: endpoint.url,
    voiceStage: "error",
    serverVersion: payload.version,
    ttsModel: payload.ttsModel,
    authModes: payload.authModes,
    retryDisabled: false,
  };
}

export function createErrorView(endpoint: ServerEndpoint, error: unknown): PopupHealthView {
  const reason =
    error instanceof Error && error.message.trim().length > 0 ? error.message.trim() : "Lỗi kết nối không xác định";
  return {
    status: "error",
    statusText: "Không nối được server",
    detailText: reason,
    endpointUrl: endpoint.url,
    voiceStage: "error",
    serverVersion: null,
    ttsModel: null,
    authModes: null,
    retryDisabled: false,
  };
}

export async function checkPopupServerHealth(
  endpoint: ServerEndpoint,
  fetcher: HealthFetcher,
): Promise<PopupHealthView> {
  try {
    const health = await fetcher(endpoint);
    return createHealthResponseView(endpoint, health);
  } catch (error: unknown) {
    return createErrorView(endpoint, error);
  }
}

export function createPopupHealthController(
  endpoint: ServerEndpoint,
  fetcher: HealthFetcher,
  onUpdate: (view: PopupHealthView) => void,
): { refresh: () => Promise<PopupHealthView> } {
  let sequence = 0;

  return {
    async refresh(): Promise<PopupHealthView> {
      const currentSequence = ++sequence;
      onUpdate(createCheckingView(endpoint));
      const nextView = await checkPopupServerHealth(endpoint, fetcher);
      if (currentSequence === sequence) {
        onUpdate(nextView);
      }
      return nextView;
    },
  };
}

export function parseVoicesPayload(payload: unknown): VoiceOption[] {
  if (!Array.isArray(payload)) {
    return [];
  }
  const voices: VoiceOption[] = [];
  for (const item of payload) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || record.id.trim().length === 0) {
      continue;
    }
    const name = typeof record.name === "string" && record.name.trim().length > 0 ? record.name.trim() : record.id.trim();
    const parts = [name];
    if (typeof record.gender === "string" && record.gender.trim().length > 0) {
      parts.push(record.gender.trim());
    }
    if (typeof record.region === "string" && record.region.trim().length > 0) {
      parts.push(record.region.trim());
    }
    voices.push({
      id: record.id.trim(),
      label: parts.join(" · "),
    });
  }
  return voices;
}

export async function fetchVoicesFromServer(
  endpoint: ServerEndpoint,
  token: string | null,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<VoiceOption[]> {
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
    const response = await fetchFn(new URL("/v1/voices", endpoint.url), { headers });
    if (!response.ok) {
      return [...SAMPLE_VOICES];
    }
    const parsed = parseVoicesPayload(await response.json());
    return parsed.length > 0 ? parsed : [...SAMPLE_VOICES];
  } catch {
    return [...SAMPLE_VOICES];
  }
}

export function extractPopupDraft(settings: DubFlowSettings): PopupFormDraft {
  return {
    playbackMode: settings.playbackMode,
    voice: settings.voice,
    originalVolume: settings.originalVolume,
    dubVolume: settings.dubVolume,
    bgAudioEnabled: settings.bgAudioEnabled,
    subtitleMode: settings.subtitleMode,
    translationSource: settings.translationSource,
  };
}

export function isPopupDraftDirty(saved: PopupFormDraft, current: PopupFormDraft): boolean {
  return (
    saved.playbackMode !== current.playbackMode ||
    saved.voice !== current.voice ||
    saved.originalVolume !== current.originalVolume ||
    saved.dubVolume !== current.dubVolume ||
    saved.bgAudioEnabled !== current.bgAudioEnabled ||
    saved.subtitleMode !== current.subtitleMode ||
    saved.translationSource !== current.translationSource
  );
}

export function mergePopupDraftIntoSettings(settings: DubFlowSettings, draft: PopupFormDraft): DubFlowSettings {
  return {
    ...settings,
    playbackMode: draft.playbackMode,
    voice: draft.voice,
    originalVolume: draft.originalVolume,
    dubVolume: draft.dubVolume,
    bgAudioEnabled: draft.bgAudioEnabled,
    subtitleMode: draft.subtitleMode,
    translationSource: draft.translationSource,
  };
}

export function buildPopupSettingsPatch(draft: PopupFormDraft): PopupFormDraft {
  return {
    playbackMode: draft.playbackMode,
    voice: draft.voice,
    originalVolume: draft.originalVolume,
    dubVolume: draft.dubVolume,
    bgAudioEnabled: draft.bgAudioEnabled,
    subtitleMode: draft.subtitleMode,
    translationSource: draft.translationSource,
  };
}

export function resolveVoiceMenuOptions(
  availableVoices: readonly VoiceOption[],
  selectedVoiceId: string,
): { options: VoiceOption[]; activeOption: VoiceOption } {
  const baseList = availableVoices.length > 0 ? [...availableVoices] : [...SAMPLE_VOICES];
  const trimmed = selectedVoiceId.trim();
  if (trimmed.length === 0) {
    return {
      options: baseList,
      activeOption: baseList[0]!,
    };
  }
  const matched = baseList.find((item) => item.id === trimmed || item.label === trimmed);
  if (matched) {
    return {
      options: baseList,
      activeOption: matched,
    };
  }
  const placeholder: VoiceOption = {
    id: trimmed,
    label: `${trimmed} (đã lưu)`,
  };
  return {
    options: [placeholder, ...baseList],
    activeOption: placeholder,
  };
}

export function reconcilePopupDraftOnExternalUpdate(
  savedDraft: PopupFormDraft,
  currentDraft: PopupFormDraft,
  nextSettings: DubFlowSettings,
): { nextSavedDraft: PopupFormDraft; nextDraft: PopupFormDraft } {
  const nextSavedDraft = extractPopupDraft(nextSettings);
  const nextDraft: PopupFormDraft = {
    playbackMode: currentDraft.playbackMode === savedDraft.playbackMode ? nextSavedDraft.playbackMode : currentDraft.playbackMode,
    voice: currentDraft.voice === savedDraft.voice ? nextSavedDraft.voice : currentDraft.voice,
    originalVolume:
      currentDraft.originalVolume === savedDraft.originalVolume ? nextSavedDraft.originalVolume : currentDraft.originalVolume,
    dubVolume: currentDraft.dubVolume === savedDraft.dubVolume ? nextSavedDraft.dubVolume : currentDraft.dubVolume,
    bgAudioEnabled:
      currentDraft.bgAudioEnabled === savedDraft.bgAudioEnabled ? nextSavedDraft.bgAudioEnabled : currentDraft.bgAudioEnabled,
    subtitleMode: currentDraft.subtitleMode === savedDraft.subtitleMode ? nextSavedDraft.subtitleMode : currentDraft.subtitleMode,
    translationSource:
      currentDraft.translationSource === savedDraft.translationSource
        ? nextSavedDraft.translationSource
        : currentDraft.translationSource,
  };
  return { nextSavedDraft, nextDraft };
}
