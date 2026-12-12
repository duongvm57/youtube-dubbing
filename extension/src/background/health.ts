import type { ServerEndpoint } from "../shared/server-endpoint.ts";

export interface ServerHealth {
  version: string;
  state: "loading" | "ready" | "error";
  ttsModel: string;
  sepModel: string | null;
  ytdlpVersion: string;
  authModes: string[];
}

export async function fetchServerHealth(endpoint: ServerEndpoint): Promise<ServerHealth> {
  const response = await fetch(new URL("/v1/health", endpoint.url));
  if (!response.ok) {
    throw new Error(`server health HTTP ${response.status}`);
  }
  return (await response.json()) as ServerHealth;
}
