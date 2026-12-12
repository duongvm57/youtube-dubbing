export const DEFAULT_SERVER_URL = "http://127.0.0.1:8765";

export type ServerEndpointKind = "local" | "private" | "public";

export interface ServerEndpoint {
  url: string;
  kind: ServerEndpointKind;
}

export const DEFAULT_SERVER_ENDPOINT: ServerEndpoint = {
  url: DEFAULT_SERVER_URL,
  kind: "local",
};

export function classifyServerEndpoint(_input: string | URL): ServerEndpoint {
  throw new Error("chưa implement");
}
