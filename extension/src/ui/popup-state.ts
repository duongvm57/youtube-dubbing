import type { ServerHealth } from "../background/health.ts";
import type { ServerEndpoint } from "../shared/server-endpoint.ts";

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
    statusText: "Đang kiểm tra server...",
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
      statusText: "Server đang nạp model",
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
  const reason = error instanceof Error && error.message.trim().length > 0 ? error.message.trim() : "Lỗi kết nối không xác định";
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
