import assert from "node:assert/strict";
import test from "node:test";
import {
  buildServerSaveUpdate,
  formatViGb,
  INSTALL_COMMANDS,
  parseSettingsSectionFromHash,
  probeAiEndpoint,
  probeServerConnection,
  validateAiConfig,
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
