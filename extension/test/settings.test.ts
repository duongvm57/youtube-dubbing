import assert from "node:assert/strict";
import test from "node:test";
import { LOCAL_SERVER_URL } from "../src/ui/endpoint-classifier.ts";
import {
  buildServerSaveUpdate,
  clearServerCache,
  createServerCheckController,
  formatViGb,
  INSTALL_COMMANDS,
  parseSettingsSectionFromHash,
  probeAiEndpoint,
  probeServerConnection,
  selectServerPreset,
  syncServerCacheLimit,
  validateAiConfig,
  type CacheStats,
  type ServerProbeResult,
} from "../src/ui/settings-state.ts";
import { createDefaultSettings } from "../src/ui/settings-store.ts";

test("probe_server_connection_handles_ready_host_not_allowed_401_and_network_error", async () => {
  const readyEndpoint = { url: "http://127.0.0.1:8765", kind: "local" as const };
  const calls: string[] = [];
  const okFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/v1/health")) {
      return new Response(
        JSON.stringify({
          version: "0.1.0",
          state: "ready",
          ttsModel: "vieneu-turbo",
          sepModel: null,
          ytdlpVersion: "2026.01.01",
          authModes: ["token"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify([{ id: "v1", name: "Ngọc Anh" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  const readyResult = await probeServerConnection(readyEndpoint, "demo-token", okFetch);
  assert.equal(readyResult.status, "ready");
  assert.equal(readyResult.voiceCount, 1);
  assert.deepEqual(calls, ["http://127.0.0.1:8765/v1/health", "http://127.0.0.1:8765/v1/voices"]);

  const hostDeniedCalls: string[] = [];
  const hostDeniedFetch = (async (input: string | URL | Request) => {
    hostDeniedCalls.push(String(input));
    return new Response(JSON.stringify({ error: "host_not_allowed", host: "lap-330:8765" }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const hostDenied = await probeServerConnection(
    { url: "http://lap-330:8765", kind: "private" },
    "demo-token",
    hostDeniedFetch,
  );
  assert.equal(hostDenied.status, "error");
  assert.equal(hostDenied.hostNotAllowedHost, "lap-330:8765");
  assert.match(hostDenied.feedback, /YD_PUBLIC_URLS/);
  assert.deepEqual(hostDeniedCalls, ["http://lap-330:8765/v1/health"]);

  const badTokenFetch = (async (input: string | URL | Request) => {
    if (String(input).endsWith("/v1/health")) {
      return new Response(
        JSON.stringify({
          version: "0.1.0",
          state: "ready",
          ttsModel: "stub",
          sepModel: null,
          ytdlpVersion: "stub",
          authModes: ["token"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ detail: "unauthorized" }), { status: 401 });
  }) as typeof fetch;
  const badToken = await probeServerConnection(readyEndpoint, "wrong-tok", badTokenFetch);
  assert.equal(badToken.status, "error");
  assert.equal(badToken.tokenError, true);
  assert.match(badToken.heading, /Token sai/);

  const offlineFetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  const offline = await probeServerConnection(readyEndpoint, "demo-token", offlineFetch);
  assert.equal(offline.status, "error");
  assert.equal(offline.tokenError, false);
  assert.match(offline.feedback, /Không kết nối được/);
});

test("build_server_save_update_validates_url_and_token", () => {
  const base = createDefaultSettings();
  const rejected = buildServerSaveUpdate(base, "http://dub.example.com", false, "tok");
  assert.equal(rejected.ok, false);

  const savedDefault = buildServerSaveUpdate(base, "http://127.0.0.1:8765", true, "  tok-1  ");
  assert.equal(savedDefault.ok, true);
  if (savedDefault.ok) {
    assert.equal(savedDefault.nextSettings.serverUrl, null);
    assert.deepEqual(savedDefault.nextSettings.pairing, {
      origin: "http://127.0.0.1:8765",
      token: "tok-1",
    });
  }
});

test("ai_config_validation_and_probe_handle_401_and_success", async () => {
  const emptyOk = validateAiConfig({ apiUrl: "", apiKey: "", model: "" });
  assert.equal(emptyOk.ok, true);

  const missingModel = validateAiConfig({ apiUrl: "https://api.example.com/v1", apiKey: "k1", model: "" });
  assert.equal(missingModel.ok, false);

  const unauthorizedFetch = (async () => new Response("{}", { status: 401 })) as typeof fetch;
  const res401 = await probeAiEndpoint(
    { apiUrl: "https://api.example.com/v1", apiKey: "bad-key", model: "gpt-4o-mini" },
    unauthorizedFetch,
  );
  assert.equal(res401.ok, false);
  assert.match(res401.fieldError ?? "", /401/);

  const okFetch = (async () => new Response('{"data":[]}', { status: 200 })) as typeof fetch;
  const resOk = await probeAiEndpoint(
    { apiUrl: "https://api.example.com/v1/", apiKey: "good-key", model: "gpt-4o-mini" },
    okFetch,
  );
  assert.equal(resOk.ok, true);
  assert.equal(resOk.fieldError, null);
});

test("settings_helpers_parse_hashes_format_gb_and_expose_clean_install_commands", () => {
  assert.equal(parseSettingsSectionFromHash("#ai"), "ai");
  assert.equal(parseSettingsSectionFromHash("#cache"), "cache");
  assert.equal(parseSettingsSectionFromHash("#install"), "install");
  assert.equal(parseSettingsSectionFromHash("#unknown"), "server");
  assert.equal(formatViGb(0), "0");
  assert.equal(formatViGb(2_100_000_000), "2,1");
  assert.ok(INSTALL_COMMANDS.mac.cmd.includes("dubflow.example"));
  assert.ok(INSTALL_COMMANDS.linux.cmd.includes("dubflow.example"));
  assert.ok(INSTALL_COMMANDS.docker.cmd.includes("127.0.0.1:8765:8765"));
});

test("local_preset_selects_fixed_loopback_url_and_saves_explicit_url_even_with_hosted_default", () => {
  const hostedDefault = "https://dub.example.com";
  assert.equal(LOCAL_SERVER_URL, "http://127.0.0.1:8765");

  const defaultPreset = selectServerPreset("default", hostedDefault);
  assert.deepEqual(defaultPreset, {
    url: "https://dub.example.com",
    useBuildDefault: true,
  });

  const localPreset = selectServerPreset("local", hostedDefault);
  assert.deepEqual(localPreset, {
    url: "http://127.0.0.1:8765",
    useBuildDefault: false,
  });

  const base = createDefaultSettings();
  const savedDefault = buildServerSaveUpdate(base, defaultPreset.url, defaultPreset.useBuildDefault, "tok-hosted");
  assert.equal(savedDefault.ok, true);
  if (savedDefault.ok) {
    assert.equal(savedDefault.patch.serverUrl, null);
    assert.equal(savedDefault.endpoint.url, "https://dub.example.com");
    assert.equal(savedDefault.endpoint.kind, "public");
  }

  const savedLocal = buildServerSaveUpdate(base, localPreset.url, localPreset.useBuildDefault, "tok-local");
  assert.equal(savedLocal.ok, true);
  if (savedLocal.ok) {
    assert.equal(savedLocal.patch.serverUrl, "http://127.0.0.1:8765");
    assert.equal(savedLocal.nextSettings.serverUrl, "http://127.0.0.1:8765");
    assert.equal(savedLocal.endpoint.kind, "local");
  }
});

test("clear_server_cache_requires_token_calls_get_then_delete_per_key_and_reports_errors_honestly", async () => {
  const endpoint = { url: "http://127.0.0.1:8765", kind: "local" as const };

  let calledWhenNoToken = false;
  const noTokenRes = await clearServerCache(endpoint, null, (async () => {
    calledWhenNoToken = true;
    return new Response("{}", { status: 200 });
  }) as typeof fetch);
  assert.equal(calledWhenNoToken, false);
  assert.equal(noTokenRes.ok, false);
  assert.equal(noTokenRes.status, "no_token");
  assert.match(noTokenRes.feedback, /Bearer token/i);
  assert.match(noTokenRes.feedback, /owner/i);
  assert.equal(noTokenRes.feedback.includes("Đã gửi yêu cầu xoá"), false);

  // 404 on GET /v1/cache -> honest unsupported report
  const notFoundRes = await clearServerCache(
    endpoint,
    "owner-tok",
    (async () => new Response('{"detail":"Not Found"}', { status: 404 })) as typeof fetch,
  );
  assert.equal(notFoundRes.ok, false);
  assert.equal(notFoundRes.status, "unsupported");
  assert.equal(notFoundRes.httpStatus, 404);
  assert.match(notFoundRes.feedback, /\/v1\/cache/);
  assert.match(notFoundRes.feedback, /404/);

  // 401 / 403 / 500 on GET /v1/cache
  const unauthRes = await clearServerCache(
    endpoint,
    "bad-tok",
    (async () => new Response("{}", { status: 401 })) as typeof fetch,
  );
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.status, "unauthorized");
  assert.match(unauthRes.feedback, /401/);

  const forbiddenRes = await clearServerCache(
    endpoint,
    "user-tok",
    (async () => new Response("{}", { status: 403 })) as typeof fetch,
  );
  assert.equal(forbiddenRes.ok, false);
  assert.equal(forbiddenRes.status, "forbidden");
  assert.match(forbiddenRes.feedback, /403/);

  // Happy path: GET /v1/cache -> DELETE /v1/cache/{key} for each key, NEVER DELETE /v1/cache
  const requests: Array<{ method: string; url: string; auth: string | null }> = [];
  const okFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const url = String(input);
    const headers = new Headers(init?.headers);
    requests.push({ method, url, auth: headers.get("authorization") });
    if (method === "GET" && url === "http://127.0.0.1:8765/v1/cache") {
      return new Response(
        JSON.stringify({
          totalBytes: 1_500_000_000,
          items: [{ key: "clips/abc" }, { key: "bg/vid-1" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (method === "DELETE" && url.startsWith("http://127.0.0.1:8765/v1/cache/")) {
      return new Response(null, { status: 204 });
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const cleared = await clearServerCache(endpoint, "owner-tok", okFetch);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.status, "cleared");
  assert.equal(cleared.deletedCount, 2);
  assert.deepEqual(requests, [
    { method: "GET", url: "http://127.0.0.1:8765/v1/cache", auth: "Bearer owner-tok" },
    { method: "DELETE", url: "http://127.0.0.1:8765/v1/cache/clips%2Fabc", auth: "Bearer owner-tok" },
    { method: "DELETE", url: "http://127.0.0.1:8765/v1/cache/bg%2Fvid-1", auth: "Bearer owner-tok" },
  ]);

  // DELETE returning 403 stops and reports error honestly
  const partialFailFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if ((init?.method ?? "GET") === "GET") {
      return new Response(JSON.stringify({ items: [{ key: "k1" }, { key: "k2" }] }), { status: 200 });
    }
    if (String(input).endsWith("/k1")) {
      return new Response(null, { status: 204 });
    }
    return new Response("{}", { status: 403 });
  }) as typeof fetch;
  const partialFail = await clearServerCache(endpoint, "user-tok", partialFailFetch);
  assert.equal(partialFail.ok, false);
  assert.equal(partialFail.status, "forbidden");
  assert.equal(partialFail.deletedCount, 1);
  assert.match(partialFail.feedback, /403/);
});

test("sync_server_cache_limit_calls_put_config_and_reports_honest_status", async () => {
  const endpoint = { url: "http://127.0.0.1:8765", kind: "local" as const };

  const localOnlyNoToken = await syncServerCacheLimit(endpoint, null, 8, (async () => {
    throw new Error("should not call fetch");
  }) as typeof fetch);
  assert.equal(localOnlyNoToken.ok, true);
  assert.equal(localOnlyNoToken.syncedToServer, false);
  assert.equal(localOnlyNoToken.status, "local_only_no_token");
  assert.match(localOnlyNoToken.feedback, /cục bộ/);

  let capturedBody: unknown = null;
  let capturedMethod = "";
  let capturedUrl = "";
  const synced = await syncServerCacheLimit(endpoint, "owner-tok", 12, (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    capturedUrl = String(input);
    capturedMethod = init?.method ?? "GET";
    capturedBody = JSON.parse(String(init?.body ?? "{}"));
    return new Response("{}", { status: 200 });
  }) as typeof fetch);
  assert.equal(synced.ok, true);
  assert.equal(synced.syncedToServer, true);
  assert.equal(capturedMethod, "PUT");
  assert.equal(capturedUrl, "http://127.0.0.1:8765/v1/config");
  assert.deepEqual(capturedBody, { cacheLimitBytes: 12_000_000_000 });

  const notFound = await syncServerCacheLimit(
    endpoint,
    "owner-tok",
    12,
    (async () => new Response("{}", { status: 404 })) as typeof fetch,
  );
  assert.equal(notFound.ok, true);
  assert.equal(notFound.syncedToServer, false);
  assert.equal(notFound.status, "local_only_unsupported");
  assert.match(notFound.feedback, /404/);

  const forbidden = await syncServerCacheLimit(
    endpoint,
    "user-tok",
    12,
    (async () => new Response("{}", { status: 403 })) as typeof fetch,
  );
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.syncedToServer, false);
  assert.equal(forbidden.status, "forbidden");
  assert.match(forbidden.feedback, /403/);
});

test("server_check_controller_ignores_stale_probe_and_cache_stats_responses", async () => {
  const endpointA = { url: "http://127.0.0.1:8765", kind: "local" as const };
  const endpointB = { url: "http://192.168.1.5:8765", kind: "private" as const };

  const probeResolvers: Array<(res: ServerProbeResult) => void> = [];
  const cacheResolvers: Array<(stats: CacheStats) => void> = [];

  const controller = createServerCheckController(
    () =>
      new Promise<ServerProbeResult>((resolve) => {
        probeResolvers.push(resolve);
      }),
    () =>
      new Promise<CacheStats>((resolve) => {
        cacheResolvers.push(resolve);
      }),
  );

  const appliedProbes: ServerProbeResult[] = [];
  const appliedStats: CacheStats[] = [];
  const handlers = {
    onStart: () => undefined,
    onProbe: (res: ServerProbeResult) => appliedProbes.push(res),
    onCacheStats: (stats: CacheStats) => appliedStats.push(stats),
  };

  const firstCheck = controller.check(endpointA, "tok-a", handlers);
  const secondCheck = controller.check(endpointB, "tok-b", handlers);

  // Second check completes first
  probeResolvers[1]?.({
    status: "ready",
    heading: "Đã nối",
    feedback: "B ready",
    endpoint: endpointB,
    health: null,
    voiceCount: 2,
    hostNotAllowedHost: null,
    tokenError: false,
    checkedAt: "10:01",
  });
  await Promise.resolve();
  cacheResolvers[0]?.({ totalBytes: 500, voiceBytes: 500, bgBytes: 0, subBytes: 0, fromServer: true });
  await secondCheck;

  // Stale first check resolves late
  probeResolvers[0]?.({
    status: "error",
    heading: "Không kết nối được server",
    feedback: "A failed",
    endpoint: endpointA,
    health: null,
    voiceCount: null,
    hostNotAllowedHost: null,
    tokenError: false,
    checkedAt: "10:00",
  });
  await firstCheck;

  assert.equal(appliedProbes.length, 1);
  assert.equal(appliedProbes[0]?.endpoint.url, endpointB.url);
  assert.equal(appliedStats.length, 1);
  assert.equal(appliedStats[0]?.totalBytes, 500);
});
