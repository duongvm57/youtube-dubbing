import assert from "node:assert/strict";
import test from "node:test";
import { fetchServerHealth } from "../src/background/health.ts";

test("fetch_server_health_calls_v1_health_at_endpoint_url", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  const healthPayload = {
    version: "0.1.0",
    state: "ready",
    ttsModel: "stub",
    sepModel: null,
    ytdlpVersion: "stub",
    authModes: ["token"],
  };

  globalThis.fetch = (async (input) => {
    calls.push(String(input));
    return new Response(JSON.stringify(healthPayload), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const health = await fetchServerHealth({ url: "http://127.0.0.1:8765", kind: "local" });
    assert.deepEqual(calls, ["http://127.0.0.1:8765/v1/health"]);
    assert.deepEqual(health, healthPayload);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
