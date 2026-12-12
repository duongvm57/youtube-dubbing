import type { ServerHealth } from "../background/health.ts";
import type { ServerEndpoint } from "../shared/server-endpoint.ts";
import { classifyServerUrl, formatEndpointHost, validateBearerToken } from "./endpoint-classifier.ts";
import type { AiTranslationConfig, DubFlowSettings } from "./settings-store.ts";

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

export function buildServerSaveUpdate(
  currentSettings: DubFlowSettings,
  rawUrl: string,
  useBuildDefault: boolean,
  rawToken: string,
): { ok: true; nextSettings: DubFlowSettings; endpoint: ServerEndpoint; httpWarning: string | null } | { ok: false; urlError: string | null; tokenError: string | null } {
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

  return {
    ok: true,
    endpoint,
    httpWarning: classified.httpWarning,
    nextSettings: {
      ...currentSettings,
      serverUrl: useBuildDefault ? null : endpoint.url,
      pairing: nextPairing,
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
    const data = (await response.json()) as Record<string, unknown>;
    const totalBytes = typeof data.totalBytes === "number" ? data.totalBytes : 0;
    const voiceBytes = typeof data.voiceBytes === "number" ? data.voiceBytes : 0;
    const bgBytes = typeof data.bgBytes === "number" ? data.bgBytes : 0;
    const subBytes = typeof data.subBytes === "number" ? data.subBytes : 0;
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
