import http from 'node:http';
import { fileURLToPath } from 'node:url';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function translateLine(line) {
  return `vi: ${line}`;
}

function applyFaultScenario(values, scenario, cloneValue) {
  const copy = values.map(cloneValue);
  if (copy.length === 0) {
    return copy;
  }
  if (scenario === 'missing') {
    copy.splice(Math.floor(copy.length / 2), 1);
  } else if (scenario === 'duplicate') {
    copy.splice(1, 0, cloneValue(copy[0]));
  } else if (scenario === 'reorder' && copy.length > 1) {
    [copy[0], copy[1]] = [copy[1], copy[0]];
  }
  return copy;
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
  }
  return body.length === 0 ? {} : JSON.parse(body);
}

function rateLimitDecision(counters, key, scenario) {
  if (scenario !== 'rate-limit-after-3') {
    return false;
  }
  const state = counters.get(key) ?? { successfulRequests: 0, limited: false };
  if (!state.limited && state.successfulRequests >= 3) {
    state.limited = true;
    counters.set(key, state);
    return true;
  }
  state.successfulRequests += 1;
  counters.set(key, state);
  return false;
}

function mockHeaders(request) {
  return {
    scenario: request.headers['x-spike-scenario'] ?? 'ok',
    runId: request.headers['x-spike-run-id'] ?? 'default',
    latencyMs: Number(request.headers['x-spike-latency-ms'] ?? '1'),
  };
}

function totalTextLength(items) {
  return items.reduce((total, item) => total + (typeof item.text === 'string' ? item.text.length : 0), 0);
}

function extractOpenAiItems(body) {
  const content = body?.messages?.at(-1)?.content;
  if (typeof content !== 'string') {
    return [];
  }
  const parsed = JSON.parse(content);
  return Array.isArray(parsed.items) ? parsed.items : [];
}

export function createMockServer() {
  const counters = new Map();

  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const { scenario, runId, latencyMs } = mockHeaders(request);
      await sleep(latencyMs);

      if (request.method === 'GET' && url.pathname === '/translate_a/single') {
        const key = `gtx:${runId}:${scenario}`;
        if (scenario === 'always-429' || rateLimitDecision(counters, key, scenario)) {
          sendJson(response, 429, { error: 'rate_limited' }, { 'retry-after': '1' });
          return;
        }
        if (scenario === 'http-500') {
          sendJson(response, 500, { error: 'forced_http_500' });
          return;
        }
        const q = url.searchParams.get('q') ?? '';
        const sourceLines = q.length === 0 ? [] : q.split('\n');
        const faultedLines = applyFaultScenario(sourceLines, scenario, (line) => line);
        if (scenario === 'drop-marker' && faultedLines.length > 1) {
          faultedLines[1] = faultedLines[1].replace(/#\d{4}\s*/, '');
        }
        const outputLines = faultedLines.map(translateLine);
        const translatedText = outputLines.join('\n');
        sendJson(response, 200, [[[translatedText, q, null, null, 10]], null, 'en']);
        return;
      }

      if (request.method === 'POST' && url.pathname === '/v1/chat/completions') {
        const key = `openai:${runId}:${scenario}`;
        if (scenario === 'always-429' || rateLimitDecision(counters, key, scenario)) {
          sendJson(response, 429, { error: { message: 'rate_limited', type: 'rate_limit_error' } }, { 'retry-after': '1' });
          return;
        }
        if (scenario === 'http-500') {
          sendJson(response, 500, { error: { message: 'forced_http_500', type: 'server_error' } });
          return;
        }
        const body = await readJsonBody(request);
        const items = extractOpenAiItems(body);
        const outputItems = applyFaultScenario(items, scenario, (item) => ({ ...item })).map((item) => ({
          id: item.id,
          text: translateLine(item.text),
        }));
        if (scenario === 'invalid-items' && outputItems.length > 0) {
          outputItems[0] = { ...outputItems[0], text: '' };
          if (outputItems.length > 1) {
            outputItems[1] = { ...outputItems[1], text: null };
          }
        }
        sendJson(response, 200, {
          id: 'chatcmpl-spike-mock',
          object: 'chat.completion',
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: {
                role: 'assistant',
                content: JSON.stringify(
                  scenario === 'invalid-shape'
                    ? { translations: { items: outputItems } }
                    : { translations: outputItems },
                ),
              },
            },
          ],
          usage: {
            prompt_tokens: totalTextLength(items),
            completion_tokens: totalTextLength(outputItems),
            total_tokens: totalTextLength(items) + totalTextLength(outputItems),
          },
        });
        return;
      }

      sendJson(response, 404, { error: 'not_found' });
    } catch (error) {
      sendJson(response, 500, { error: 'mock_server_error', message: error instanceof Error ? error.message : String(error) });
    }
  });
}

export async function startMockServer({ host = '127.0.0.1', port = 0 } = {}) {
  const server = createMockServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  return {
    server,
    host,
    port: address.port,
    baseUrl: `http://${host}:${address.port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const instance = await startMockServer();
  console.log(`mock translation server listening at ${instance.baseUrl}`);
}
