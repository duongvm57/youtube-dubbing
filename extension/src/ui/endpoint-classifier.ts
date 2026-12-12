import {
  DEFAULT_SERVER_ENDPOINT,
  LOCAL_SERVER_URL,
  type ServerEndpoint,
  type ServerEndpointKind,
} from "../shared/server-endpoint.ts";

export { DEFAULT_SERVER_ENDPOINT, LOCAL_SERVER_URL };

export type ServerUrlClassification =
  | {
      ok: true;
      endpoint: ServerEndpoint;
      isTailscale: boolean;
      httpWarning: string | null;
    }
  | {
      ok: false;
      error: string;
    };

export type TokenValidationResult =
  | {
      ok: true;
      token: string;
    }
  | {
      ok: false;
      error: string;
    };

const PRIVATE_SUFFIXES = [".local", ".home.arpa", ".lan", ".internal"];

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const value = Number(part);
    if (value < 0 || value > 255) {
      return null;
    }
    octets.push(value);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function classifyIpv4(octets: [number, number, number, number]): { kind: ServerEndpointKind; isTailscale: boolean } {
  const [a, b] = octets;
  if (a === 127) {
    return { kind: "local", isTailscale: false };
  }
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) {
    return { kind: "private", isTailscale: false };
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return { kind: "private", isTailscale: true };
  }
  return { kind: "public", isTailscale: false };
}

function parseIpv6Groups(raw: string): number[] | null {
  const inner = raw.toLowerCase();
  if (!inner.includes(":")) {
    return null;
  }
  const doubleColonParts = inner.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const expandSegment = (segment: string): number[] | null => {
    if (segment.length === 0) {
      return [];
    }
    const tokens = segment.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (token.includes(".")) {
        if (i !== tokens.length - 1) {
          return null;
        }
        const ipv4 = parseIpv4(token);
        if (!ipv4) {
          return null;
        }
        groups.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) {
          return null;
        }
        groups.push(Number.parseInt(token, 16));
      }
    }
    return groups;
  };

  if (doubleColonParts.length === 1) {
    const groups = expandSegment(doubleColonParts[0]!);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = expandSegment(doubleColonParts[0]!);
  const right = expandSegment(doubleColonParts[1]!);
  if (!left || !right) {
    return null;
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isIpv6Loopback(groups: number[]): boolean {
  return (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0 &&
    groups[6] === 0 &&
    groups[7] === 1
  );
}

function extractMappedIpv4(groups: number[]): [number, number, number, number] | null {
  const isMapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff;
  if (!isMapped) {
    return null;
  }
  const hi = groups[6]!;
  const lo = groups[7]!;
  return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
}

export function classifyServerUrl(rawInput: string): ServerUrlClassification {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Hãy nhập địa chỉ URL của server." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Địa chỉ URL không hợp lệ. Ví dụ: http://127.0.0.1:8765 hoặc https://dub.example.com" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Chỉ hỗ trợ địa chỉ http:// hoặc https://." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Không đặt tên đăng nhập hoặc mật khẩu trong URL server." };
  }

  const rawHostname = parsed.hostname.toLowerCase();
  const isBracketedIpv6 = rawHostname.startsWith("[") && rawHostname.endsWith("]");
  const strippedHost = isBracketedIpv6 ? rawHostname.slice(1, -1) : rawHostname.replace(/\.+$/, "");

  if (strippedHost.length === 0) {
    return { ok: false, error: "Địa chỉ server thiếu tên máy hoặc IP." };
  }

  let kind: ServerEndpointKind;
  let isTailscale = false;

  if (isBracketedIpv6) {
    const groups = parseIpv6Groups(strippedHost);
    if (!groups) {
      return { ok: false, error: "Địa chỉ IPv6 không hợp lệ." };
    }
    if (isIpv6Loopback(groups)) {
      const port = parsed.port || "8765";
      return {
        ok: false,
        error: `Server không nghe trên [::1]. Hãy dùng http://127.0.0.1:${port}.`,
      };
    }
    const mapped = extractMappedIpv4(groups);
    if (mapped) {
      const v4 = classifyIpv4(mapped);
      kind = v4.kind;
      isTailscale = v4.isTailscale;
    } else if ((groups[0]! & 0xfe00) === 0xfc00) {
      kind = "private";
      isTailscale = groups[0] === 0xfd7a && groups[1] === 0x115c && groups[2] === 0xa1e0;
    } else if ((groups[0]! & 0xffc0) === 0xfe80) {
      kind = "private";
    } else {
      kind = "public";
    }
  } else {
    const ipv4 = parseIpv4(strippedHost);
    if (ipv4) {
      const v4 = classifyIpv4(ipv4);
      kind = v4.kind;
      isTailscale = v4.isTailscale;
    } else if (strippedHost === "localhost" || strippedHost.endsWith(".localhost")) {
      kind = "local";
    } else if (!strippedHost.includes(".")) {
      kind = "private";
    } else if (strippedHost.endsWith(".ts.net")) {
      kind = "private";
      isTailscale = true;
    } else if (PRIVATE_SUFFIXES.some((suffix) => strippedHost.endsWith(suffix))) {
      kind = "private";
    } else {
      kind = "public";
    }
  }

  if (kind === "public" && parsed.protocol === "http:") {
    return {
      ok: false,
      error:
        "Địa chỉ này không phải mạng riêng nên phải dùng HTTPS. Nếu server nằm trong mạng của bạn, hãy dùng IP hoặc tên MagicDNS.",
    };
  }

  const normalizedHost = isBracketedIpv6 ? `[${strippedHost}]` : strippedHost;
  const portSegment = parsed.port ? `:${parsed.port}` : "";
  const normalizedOrigin = `${parsed.protocol}//${normalizedHost}${portSegment}`;

  const httpWarning =
    kind === "private" && parsed.protocol === "http:" && !isTailscale
      ? "Nếu không đi qua Tailscale, token đi qua mạng dạng rõ."
      : null;

  return {
    ok: true,
    endpoint: {
      url: normalizedOrigin,
      kind,
    },
    isTailscale,
    httpWarning,
  };
}

export function validateBearerToken(rawToken: string): TokenValidationResult {
  const token = rawToken.trim();
  if (token.length === 0) {
    return { ok: true, token: "" };
  }
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) {
      return { ok: false, error: "Token có ký tự lạ, hãy dán lại." };
    }
  }
  return { ok: true, token };
}

export function formatEndpointHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.host.replace(/\.+$/, "");
  } catch {
    return url;
  }
}

export function serverKindLabel(kind: ServerEndpointKind): string {
  if (kind === "local") {
    return "Server máy bạn";
  }
  if (kind === "private") {
    return "Server mạng riêng";
  }
  return "Server internet";
}

export function serverKindShortLabel(kind: ServerEndpointKind): string {
  if (kind === "local") {
    return "Máy này";
  }
  if (kind === "private") {
    return "Mạng riêng";
  }
  return "Internet";
}

export function voiceStageLabel(kind: ServerEndpointKind): string {
  if (kind === "local") {
    return "Giọng (máy bạn)";
  }
  if (kind === "private") {
    return "Giọng (mạng riêng)";
  }
  return "Giọng (server)";
}
