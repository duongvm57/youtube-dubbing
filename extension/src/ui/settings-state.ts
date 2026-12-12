import type { ServerHealth } from "../background/health.ts";
import { DEFAULT_SERVER_ENDPOINT, LOCAL_SERVER_URL, type ServerEndpoint } from "../shared/server-endpoint.ts";
import { classifyServerUrl, formatEndpointHost, validateBearerToken } from "./endpoint-classifier.ts";
import type { AiTranslationConfig, DubFlowSettings, ServerPairing } from "./settings-store.ts";

export type SettingsNavSection = "server" | "ai" | "cache" | "install";
export type InstallPlatform = "mac" | "linux" | "docker";

export interface ServerProbeResult {
  status: "ready" | "loading" | "error";
  heading: string;
  feedback: string;
  endpoint: ServerEndpoint;
  health: ServerHealth | null;
  voiceCount: number | null;
  hostNotAllowedHost: string | null;
  tokenError: boolean;
  checkedAt: string;
}

export interface AiProbeResult {
  ok: boolean;
  fieldError: string | null;
  feedback: string;
}

export interface CacheStats {
  totalBytes: number;
  voiceBytes: number;
  bgBytes: number;
  subBytes: number;
  fromServer: boolean;
}

export interface CacheClearResult {
  ok: boolean;
  status: "cleared" | "empty" | "no_token" | "unsupported" | "unauthorized" | "forbidden" | "error";
  httpStatus: number | null;
  deletedCount: number;
  feedback: string;
}

export interface CacheLimitSyncResult {
  ok: boolean;
  syncedToServer: boolean;
  status: "synced" | "local_only_no_token" | "local_only_unsupported" | "unauthorized" | "forbidden" | "error";
  httpStatus: number | null;
  cacheLimitBytes: number;
  feedback: string;
}

export interface ServerPresetSelection {
  url: string;
  useBuildDefault: boolean;
}

export interface ServerCheckHandlers {
  onStart: () => void;
  onProbe: (result: ServerProbeResult) => void;
  onCacheStats: (stats: CacheStats) => void;
}

export interface InstallCommandInfo {
  platform: InstallPlatform;
  tabId: string;
  cmd: string;
  notePrefix: string;
}

export const INSTALL_COMMANDS: Record<InstallPlatform, InstallCommandInfo> = {
  mac: {
    platform: "mac",
    tabId: "tab-mac",
    cmd: "curl -fsSL https://dubflow.example/install.sh | sh",
    notePrefix: "Lệnh mẫu cho macOS Apple Silicon. Sau khi cài xong, mở mục ",
  },
  linux: {
    platform: "linux",
    tabId: "tab-linux",
    cmd: "curl -fsSL https://dubflow.example/install-linux.sh | sh",
    notePrefix: "Lệnh mẫu cho Windows (WSL2) và Linux. Sau khi cài xong, mở mục ",
  },
  docker: {
    platform: "docker",
    tabId: "tab-docker",
    cmd: "docker run -d -p 127.0.0.1:8765:8765 dubflow/server",
    notePrefix: "Lệnh mẫu chạy bằng Docker chỉ mở trên loopback. Sau khi khởi chạy, mở mục ",
  },
};

export function parseSettingsSectionFromHash(rawHash: string): SettingsNavSection {
  const clean = rawHash.replace(/^#/, "").trim().toLowerCase();
  if (clean === "ai" || clean === "cache" || clean === "install" || clean === "server") {
    return clean;
  }
  return "server";
}

export function formatTimeHHMM(date: Date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function formatViGb(bytes: number): string {
  const gb = Math.max(0, bytes) / 1_000_000_000;
  if (Math.abs(gb - Math.round(gb)) < 0.05) {
    return String(Math.round(gb));
  }
  return gb.toFixed(1).replace(".", ",");
}

function isValidHealth(payload: unknown): payload is ServerHealth {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }
  const record = payload as Record<string, unknown>;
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

export async function probeServerConnection(
  endpoint: ServerEndpoint,
  token: string | null,
  fetchFn: typeof fetch = globalThis.fetch,
  now: Date = new Date(),
): Promise<ServerProbeResult> {
  const checkedAt = formatTimeHHMM(now);
  const host = formatEndpointHost(endpoint.url);

  let healthResponse: Response;
  try {
    healthResponse = await fetchFn(new URL("/v1/health", endpoint.url), {
      headers: { accept: "application/json" },
    });
  } catch {
    return {
      status: "error",
      heading: endpoint.kind === "local" ? "Không nối được server trên máy bạn" : "Không kết nối được server",
      feedback: `Không kết nối được tới ${endpoint.url}.`,
      endpoint,
      health: null,
      voiceCount: null,
      hostNotAllowedHost: null,
      tokenError: false,
      checkedAt,
    };
  }

  let healthBody: unknown;
  try {
    healthBody = await healthResponse.json();
  } catch {
    healthBody = null;
  }

  if (healthResponse.status === 403 && typeof healthBody === "object" && healthBody !== null) {
    const record = healthBody as Record<string, unknown>;
    if (record.error === "host_not_allowed") {
      const rejectedHost = typeof record.host === "string" && record.host.length > 0 ? record.host : host;
      return {
        status: "error",
        heading: `Server không nhận tên ${rejectedHost}`,
        feedback: `Server đang chạy nhưng không nhận tên ${rejectedHost}. Thêm ${endpoint.url} vào YD_PUBLIC_URLS của server, hoặc dùng URL mà installer đã in ra.`,
        endpoint,
        health: null,
        voiceCount: null,
        hostNotAllowedHost: rejectedHost,
        tokenError: false,
        checkedAt,
      };
    }
  }

  if (!healthResponse.ok) {
    return {
      status: "error",
      heading: "Không kết nối được server",
      feedback: `Endpoint /v1/health trả HTTP ${healthResponse.status}.`,
      endpoint,
      health: null,
      voiceCount: null,
      hostNotAllowedHost: null,
      tokenError: false,
      checkedAt,
    };
  }

  if (!isValidHealth(healthBody)) {
    return {
      status: "error",
      heading: "Phản hồi server không hợp lệ",
      feedback: "Endpoint /v1/health trả dữ liệu sai định dạng.",
      endpoint,
      health: null,
      voiceCount: null,
      hostNotAllowedHost: null,
      tokenError: false,
      checkedAt,
    };
  }

  if (healthBody.state === "error") {
    return {
      status: "error",
      heading: "Server báo lỗi",
      feedback: `Server phiên bản ${healthBody.version} báo trạng thái lỗi.`,
      endpoint,
      health: healthBody,
      voiceCount: null,
      hostNotAllowedHost: null,
      tokenError: false,
      checkedAt,
    };
  }

  if (healthBody.state === "loading") {
    return {
      status: "loading",
      heading: "Server đang nạp model",
      feedback: `Đang khởi tạo model ${healthBody.ttsModel}. Thử kiểm tra lại sau vài giây.`,
      endpoint,
      health: healthBody,
      voiceCount: null,
      hostNotAllowedHost: null,
      tokenError: false,
      checkedAt,
    };
  }

  let voiceCount: number | null = null;
  if (token && token.length > 0) {
    try {
      const voicesRes = await fetchFn(new URL("/v1/voices", endpoint.url), {
        headers: {
          accept: "application/json",
          authorization: `Bearer ${token}`,
        },
      });
      if (voicesRes.status === 401) {
        return {
          status: "error",
          heading: "Token sai, ghép cặp lại",
          feedback: "Server đã phản hồi nhưng từ chối Bearer token hiện tại (HTTP 401).",
          endpoint,
          health: healthBody,
          voiceCount: null,
          hostNotAllowedHost: null,
          tokenError: true,
          checkedAt,
        };
      }
      if (voicesRes.ok) {
        const list = (await voicesRes.json()) as unknown;
        if (Array.isArray(list)) {
          voiceCount = list.length;
        }
      }
    } catch {
      return {
        status: "error",
        heading: "Không kết nối được server",
        feedback: `Không thể gọi /v1/voices tới ${endpoint.url}.`,
        endpoint,
        health: healthBody,
        voiceCount: null,
        hostNotAllowedHost: null,
        tokenError: false,
        checkedAt,
      };
    }
  }

  const voiceSuffix = voiceCount !== null ? ` · ${voiceCount} giọng đọc` : "";
  return {
    status: "ready",
    heading: "Đã nối",
    feedback: `Sẵn sàng tổng hợp giọng đọc${voiceSuffix}.`,
    endpoint,
    health: healthBody,
    voiceCount,
    hostNotAllowedHost: null,
    tokenError: false,
    checkedAt,
  };
}

export function selectServerPreset(
  preset: "default" | "local",
  defaultServerUrl: string = DEFAULT_SERVER_ENDPOINT.url,
): ServerPresetSelection {
  if (preset === "default") {
    return {
      url: defaultServerUrl,
      useBuildDefault: true,
    };
  }
  return {
    url: LOCAL_SERVER_URL,
    useBuildDefault: false,
  };
}

export function buildServerSaveUpdate(
  currentSettings: DubFlowSettings,
  rawUrl: string,
  useBuildDefault: boolean,
  rawToken: string,
):
  | {
      ok: true;
      nextSettings: DubFlowSettings;
      patch: { serverUrl: string | null; pairing: ServerPairing | null };
      endpoint: ServerEndpoint;
      httpWarning: string | null;
    }
  | { ok: false; urlError: string | null; tokenError: string | null } {
  const tokenCheck = validateBearerToken(rawToken);
  if (!tokenCheck.ok) {
    return { ok: false, urlError: null, tokenError: tokenCheck.error };
  }

  const classified = classifyServerUrl(rawUrl);
  if (!classified.ok) {
    return { ok: false, urlError: classified.error, tokenError: null };
  }

  const endpoint = classified.endpoint;
  const nextPairing = tokenCheck.token.length > 0 ? { origin: endpoint.url, token: tokenCheck.token } : null;
  const patch = {
    serverUrl: useBuildDefault ? null : endpoint.url,
    pairing: nextPairing,
  };

  return {
    ok: true,
    endpoint,
    httpWarning: classified.httpWarning,
    patch,
    nextSettings: {
      ...currentSettings,
      ...patch,
    },
  };
}

export function validateAiConfig(config: AiTranslationConfig): { ok: true; normalized: AiTranslationConfig } | { ok: false; error: string } {
  const apiUrl = config.apiUrl.trim();
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();

  if (!apiUrl && !apiKey && !model) {
    return { ok: true, normalized: { apiUrl: "", apiKey: "", model: "" } };
  }

  if (!apiUrl) {
    return { ok: false, error: "Hãy nhập địa chỉ API." };
  }

  let parsed: URL;
  try {
    parsed = new URL(apiUrl);
  } catch {
    return { ok: false, error: "Địa chỉ API không hợp lệ." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Địa chỉ API phải bắt đầu bằng https:// hoặc http://." };
  }

  if (!apiKey) {
    return { ok: false, error: "Hãy nhập khoá API." };
  }

  const keyCheck = validateBearerToken(apiKey);
  if (!keyCheck.ok) {
    return { ok: false, error: "Khoá API có ký tự lạ, hãy dán lại." };
  }

  if (!model) {
    return { ok: false, error: "Hãy nhập tên mô hình." };
  }

  return {
    ok: true,
    normalized: {
      apiUrl: apiUrl.replace(/\/+$/, ""),
      apiKey: keyCheck.token,
      model,
    },
  };
}

export async function probeAiEndpoint(
  config: AiTranslationConfig,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<AiProbeResult> {
  const validated = validateAiConfig(config);
  if (!validated.ok) {
    return {
      ok: false,
      fieldError: validated.error,
      feedback: "",
    };
  }

  const { apiUrl, apiKey, model } = validated.normalized;
  if (!apiUrl || !apiKey || !model) {
    return {
      ok: false,
      fieldError: "Nhập đủ Địa chỉ API, Khoá API và Mô hình trước khi kiểm tra.",
      feedback: "",
    };
  }

  try {
    const response = await fetchFn(`${apiUrl}/models`, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${apiKey}`,
      },
    });
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        fieldError: `${response.status}: khoá không hợp lệ. Kiểm tra lại khoá trong trang của nhà cung cấp.`,
        feedback: "",
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        fieldError: null,
        feedback: `Nhà cung cấp trả HTTP ${response.status}. Kiểm tra lại địa chỉ API và tên mô hình.`,
      };
    }
    return {
      ok: true,
      fieldError: null,
      feedback: `Kết nối thành công tới ${apiUrl} (mô hình ${model}).`,
    };
  } catch {
    return {
      ok: false,
      fieldError: null,
      feedback: "Không gọi được tới địa chỉ API. Kiểm tra lại đường dẫn hoặc kết nối mạng.",
    };
  }
}

function extractCacheKeys(payload: unknown): string[] | null {
  const fromList = (list: unknown[]): string[] => {
    const keys: string[] = [];
    for (const entry of list) {
      if (typeof entry === "string" && entry.trim().length > 0) {
        keys.push(entry.trim());
      } else if (typeof entry === "object" && entry !== null) {
        const record = entry as Record<string, unknown>;
        if (typeof record.key === "string" && record.key.trim().length > 0) {
          keys.push(record.key.trim());
        }
      }
    }
    return keys;
  };

  if (Array.isArray(payload)) {
    return fromList(payload);
  }
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.items)) {
    return fromList(record.items);
  }
  if (Array.isArray(record.entries)) {
    return fromList(record.entries);
  }
  if (Array.isArray(record.keys)) {
    return fromList(record.keys);
  }
  return null;
}

export async function fetchServerCacheStats(
  endpoint: ServerEndpoint,
  token: string | null,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<CacheStats> {
  const empty: CacheStats = {
    totalBytes: 0,
    voiceBytes: 0,
    bgBytes: 0,
    subBytes: 0,
    fromServer: false,
  };
  if (!token) {
    return empty;
  }
  try {
    const response = await fetchFn(new URL("/v1/cache", endpoint.url), {
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) {
      return empty;
    }
    const payload = (await response.json()) as unknown;
    if (typeof payload !== "object" || payload === null) {
      return empty;
    }
    const data = payload as Record<string, unknown>;
    let totalBytes = typeof data.totalBytes === "number" ? data.totalBytes : 0;
    const voiceBytes = typeof data.voiceBytes === "number" ? data.voiceBytes : 0;
    const bgBytes = typeof data.bgBytes === "number" ? data.bgBytes : 0;
    const subBytes = typeof data.subBytes === "number" ? data.subBytes : 0;
    if (typeof data.totalBytes !== "number" && Array.isArray(data.items)) {
      totalBytes = data.items.reduce<number>((sum, item) => {
        if (typeof item === "object" && item !== null) {
          const rec = item as Record<string, unknown>;
          const bytes =
            typeof rec.sizeBytes === "number"
              ? rec.sizeBytes
              : typeof rec.bytes === "number"
                ? rec.bytes
                : 0;
          return sum + Math.max(0, bytes);
        }
        return sum;
      }, 0);
    }
    return {
      totalBytes: Math.max(0, totalBytes),
      voiceBytes: Math.max(0, voiceBytes),
      bgBytes: Math.max(0, bgBytes),
      subBytes: Math.max(0, subBytes),
      fromServer: true,
    };
  } catch {
    return empty;
  }
}

export async function clearServerCache(
  endpoint: ServerEndpoint,
  token: string | null,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<CacheClearResult> {
  const trimmedToken = token?.trim() ?? "";
  if (trimmedToken.length === 0) {
    return {
      ok: false,
      status: "no_token",
      httpStatus: null,
      deletedCount: 0,
      feedback: "Cần nhập Bearer token (quyền owner) trong mục Kết nối server trước khi xoá bộ nhớ đệm trên server.",
    };
  }

  let listResponse: Response;
  try {
    listResponse = await fetchFn(new URL("/v1/cache", endpoint.url), {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${trimmedToken}`,
      },
    });
  } catch {
    return {
      ok: false,
      status: "error",
      httpStatus: null,
      deletedCount: 0,
      feedback: `Không kết nối được tới ${endpoint.url} để lấy danh sách bộ nhớ đệm.`,
    };
  }

  if (listResponse.status === 404) {
    return {
      ok: false,
      status: "unsupported",
      httpStatus: 404,
      deletedCount: 0,
      feedback: "Server hiện tại chưa hỗ trợ API bộ nhớ đệm (/v1/cache, HTTP 404).",
    };
  }
  if (listResponse.status === 401) {
    return {
      ok: false,
      status: "unauthorized",
      httpStatus: 401,
      deletedCount: 0,
      feedback: "Bearer token không hợp lệ hoặc bị từ chối khi đọc /v1/cache (HTTP 401).",
    };
  }
  if (listResponse.status === 403) {
    return {
      ok: false,
      status: "forbidden",
      httpStatus: 403,
      deletedCount: 0,
      feedback: "Token hiện tại không có quyền owner để quản lý bộ nhớ đệm trên server (HTTP 403).",
    };
  }
  if (!listResponse.ok) {
    return {
      ok: false,
      status: "error",
      httpStatus: listResponse.status,
      deletedCount: 0,
      feedback: `Không đọc được danh sách bộ nhớ đệm trên server (HTTP ${listResponse.status}).`,
    };
  }

  let payload: unknown;
  try {
    payload = await listResponse.json();
  } catch {
    return {
      ok: false,
      status: "error",
      httpStatus: listResponse.status,
      deletedCount: 0,
      feedback: "Phản hồi từ /v1/cache không phải JSON hợp lệ.",
    };
  }

  const keys = extractCacheKeys(payload);
  if (keys === null) {
    return {
      ok: false,
      status: "error",
      httpStatus: listResponse.status,
      deletedCount: 0,
      feedback: "Phản hồi từ /v1/cache không chứa danh sách mục hợp lệ.",
    };
  }

  if (keys.length === 0) {
    return {
      ok: true,
      status: "empty",
      httpStatus: listResponse.status,
      deletedCount: 0,
      feedback: "Bộ nhớ đệm trên server hiện đang trống, không có mục nào để xoá.",
    };
  }

  let deletedCount = 0;
  for (const key of keys) {
    let deleteResponse: Response;
    try {
      deleteResponse = await fetchFn(new URL(`/v1/cache/${encodeURIComponent(key)}`, endpoint.url), {
        method: "DELETE",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${trimmedToken}`,
        },
      });
    } catch {
      return {
        ok: false,
        status: "error",
        httpStatus: null,
        deletedCount,
        feedback: `Mất kết nối tới ${endpoint.url} khi đang xoá mục bộ nhớ đệm (đã xoá ${deletedCount}/${keys.length}).`,
      };
    }

    if (deleteResponse.status === 404) {
      return {
        ok: false,
        status: "unsupported",
        httpStatus: 404,
        deletedCount,
        feedback: `Server chưa hỗ trợ hoặc không tìm thấy mục bộ nhớ đệm (/v1/cache/${key}, HTTP 404).`,
      };
    }
    if (deleteResponse.status === 401) {
      return {
        ok: false,
        status: "unauthorized",
        httpStatus: 401,
        deletedCount,
        feedback: "Bearer token bị từ chối khi xoá bộ nhớ đệm (HTTP 401).",
      };
    }
    if (deleteResponse.status === 403) {
      return {
        ok: false,
        status: "forbidden",
        httpStatus: 403,
        deletedCount,
        feedback: "Token hiện tại không có quyền owner để xoá bộ nhớ đệm (HTTP 403).",
      };
    }
    if (!deleteResponse.ok) {
      return {
        ok: false,
        status: "error",
        httpStatus: deleteResponse.status,
        deletedCount,
        feedback: `Xoá mục bộ nhớ đệm thất bại (HTTP ${deleteResponse.status}).`,
      };
    }

    deletedCount += 1;
  }

  return {
    ok: true,
    status: "cleared",
    httpStatus: 200,
    deletedCount,
    feedback: `Đã xoá ${deletedCount} mục bộ nhớ đệm trên server.`,
  };
}

export async function syncServerCacheLimit(
  endpoint: ServerEndpoint,
  token: string | null,
  limitGb: number,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<CacheLimitSyncResult> {
  const clampedGb = Math.max(1, Math.min(100, Math.round(limitGb)));
  const cacheLimitBytes = clampedGb * 1_000_000_000;
  const trimmedToken = token?.trim() ?? "";

  if (trimmedToken.length === 0) {
    return {
      ok: true,
      syncedToServer: false,
      status: "local_only_no_token",
      httpStatus: null,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ (chưa ghép cặp Bearer token nên chưa áp lên server).`,
    };
  }

  let response: Response;
  try {
    response = await fetchFn(new URL("/v1/config", endpoint.url), {
      method: "PUT",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${trimmedToken}`,
      },
      body: JSON.stringify({ cacheLimitBytes }),
    });
  } catch {
    return {
      ok: false,
      syncedToServer: false,
      status: "error",
      httpStatus: null,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ, nhưng không kết nối được tới ${endpoint.url} để cập nhật /v1/config.`,
    };
  }

  if (response.status === 404) {
    return {
      ok: true,
      syncedToServer: false,
      status: "local_only_unsupported",
      httpStatus: 404,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ; server hiện tại chưa hỗ trợ /v1/config (HTTP 404) nên chưa áp lên server.`,
    };
  }
  if (response.status === 401) {
    return {
      ok: false,
      syncedToServer: false,
      status: "unauthorized",
      httpStatus: 401,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ, nhưng server từ chối Bearer token (HTTP 401).`,
    };
  }
  if (response.status === 403) {
    return {
      ok: false,
      syncedToServer: false,
      status: "forbidden",
      httpStatus: 403,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ, nhưng token không có quyền owner để cập nhật /v1/config (HTTP 403).`,
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      syncedToServer: false,
      status: "error",
      httpStatus: response.status,
      cacheLimitBytes,
      feedback: `Đã lưu giới hạn ${clampedGb} GB cục bộ, nhưng server trả HTTP ${response.status} khi cập nhật /v1/config.`,
    };
  }

  return {
    ok: true,
    syncedToServer: true,
    status: "synced",
    httpStatus: response.status,
    cacheLimitBytes,
    feedback: `Đã lưu giới hạn bộ nhớ đệm ${clampedGb} GB và áp dụng lên server.`,
  };
}

export function createServerCheckController(
  probeFn: (endpoint: ServerEndpoint, token: string | null) => Promise<ServerProbeResult> = probeServerConnection,
  cacheStatsFn: (endpoint: ServerEndpoint, token: string | null) => Promise<CacheStats> = fetchServerCacheStats,
): {
  check: (endpoint: ServerEndpoint, token: string | null, handlers: ServerCheckHandlers) => Promise<ServerProbeResult>;
  getSequence: () => number;
} {
  let checkSeq = 0;

  return {
    async check(
      endpoint: ServerEndpoint,
      token: string | null,
      handlers: ServerCheckHandlers,
    ): Promise<ServerProbeResult> {
      const seq = ++checkSeq;
      handlers.onStart();

      const result = await probeFn(endpoint, token);
      if (seq !== checkSeq) {
        return result;
      }
      handlers.onProbe(result);

      if (result.status === "ready") {
        const stats = await cacheStatsFn(endpoint, token);
        if (seq === checkSeq) {
          handlers.onCacheStats(stats);
        }
      }
      return result;
    },
    getSequence(): number {
      return checkSeq;
    },
  };
}
