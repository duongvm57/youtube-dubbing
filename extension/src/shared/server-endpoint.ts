declare const __DUBFLOW_BUILD_SERVER_URL__: string | undefined;

const FALLBACK_LOCAL_SERVER_URL = "http://127.0.0.1:8765";

const BUILD_SERVER_URL =
  typeof __DUBFLOW_BUILD_SERVER_URL__ === "string" && __DUBFLOW_BUILD_SERVER_URL__.length > 0
    ? __DUBFLOW_BUILD_SERVER_URL__
    : undefined;

export const DEFAULT_SERVER_URL = BUILD_SERVER_URL ?? FALLBACK_LOCAL_SERVER_URL;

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
