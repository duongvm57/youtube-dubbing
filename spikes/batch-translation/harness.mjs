import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { startMockServer } from './mock-server.mjs';

const PROVIDERS = ['gtx', 'openai'];
const BATCH_SIZES = [1, 10, 50, 100];
const INTEGRITY_SCENARIOS = ['missing', 'duplicate', 'reorder'];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function batchSegments(segments, batchSize) {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new TypeError('batchSize must be a positive integer');
  }
  const batches = [];
  for (let index = 0; index < segments.length; index += batchSize) {
    batches.push(segments.slice(index, index + batchSize));
  }
  return batches;
}

export function percentile(values, percentileValue) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const rank = (percentileValue / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) {
    return sorted[lower];
  }
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
}

export function summarizeLatencies(values) {
  if (values.length === 0) {
    return { count: 0, minMs: null, p50Ms: null, p95Ms: null, maxMs: null, meanMs: null };
  }
  return {
    count: values.length,
    minMs: Math.min(...values),
    p50Ms: percentile(values, 50),
    p95Ms: percentile(values, 95),
    maxMs: Math.max(...values),
    meanMs: values.reduce((total, value) => total + value, 0) / values.length,
  };
}

function roundMilliseconds(value) {
  return value === null ? null : Number(value.toFixed(3));
}

function roundSummary(summary) {
  return {
    count: summary.count,
    minMs: roundMilliseconds(summary.minMs),
    p50Ms: roundMilliseconds(summary.p50Ms),
    p95Ms: roundMilliseconds(summary.p95Ms),
    maxMs: roundMilliseconds(summary.maxMs),
    meanMs: roundMilliseconds(summary.meanMs),
  };
}

function longestIncreasingSubsequenceLength(values) {
  const tails = [];
  for (const value of values) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (tails[middle] < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    tails[low] = value;
  }
  return tails.length;
}

export function validateOrderedTranslations(expectedSegments, translations) {
  const expectedIndex = new Map(expectedSegments.map((segment, index) => [segment.id, index]));
  const items = Array.isArray(translations) ? translations : [];
  const seen = new Set();
  const returnedIds = [];
  let duplicate = 0;
  let unknown = 0;
  let invalid = Array.isArray(translations) ? 0 : 1;

  for (const translation of items) {
    if (!translation || typeof translation !== 'object' || Array.isArray(translation)) {
      invalid += 1;
      continue;
    }
    const id = translation.id;
    if (typeof id !== 'string' || id.length === 0) {
      invalid += 1;
      continue;
    }
    if (!expectedIndex.has(id)) {
      unknown += 1;
      continue;
    }
    if (typeof translation.text !== 'string' || translation.text.trim().length === 0) {
      invalid += 1;
      continue;
    }
    if (seen.has(id)) {
      duplicate += 1;
      continue;
    }
    seen.add(id);
    returnedIds.push(id);
  }

  const missing = expectedSegments.filter((segment) => !seen.has(segment.id)).length;
  const orderedIndexes = returnedIds.map((id) => expectedIndex.get(id));
  const wrongOrder = orderedIndexes.length - longestIncreasingSubsequenceLength(orderedIndexes);

  return {
    expected: expectedSegments.length,
    returned: items.length,
    usable: returnedIds.length,
    missing,
    duplicate,
    wrongOrder,
    unknown,
    invalid,
    extra: 0,
    incomplete: 0,
    valid: missing === 0 && duplicate === 0 && wrongOrder === 0 && unknown === 0 && invalid === 0,
    detection: 'id',
  };
}

function extractPositionMarker(line) {
  const match = /(^|\s)#(\d{4})(?=\s|$)/.exec(line);
  if (!match) {
    return { id: null, text: line };
  }
  const markerStart = match.index + match[1].length;
  const markerEnd = markerStart + 5;
  return {
    id: `s${match[2]}`,
    text: `${line.slice(0, markerStart)}${line.slice(markerEnd)}`.trim().replace(/\s+/g, ' '),
  };
}

export function validateGtxLines(expectedSegments, lines) {
  if (!Array.isArray(lines)) {
    return {
      ...validateOrderedTranslations(expectedSegments, null),
      wrongOrder: null,
      unknown: null,
      valid: false,
      detection: 'position-marker',
      markerCoverage: 0,
    };
  }
  const translations = lines.map((line) => {
    if (typeof line !== 'string') {
      return { id: null, text: null };
    }
    return extractPositionMarker(line);
  });
  const markerCount = translations.filter((translation) => translation.id !== null).length;
  const validation = validateOrderedTranslations(expectedSegments, translations);
  const markersComplete = lines.length > 0 && markerCount === lines.length;
  return {
    ...validation,
    wrongOrder: markersComplete ? validation.wrongOrder : null,
    unknown: markersComplete ? validation.unknown : null,
    valid: markersComplete && validation.valid,
    detection: 'position-marker',
    markerCoverage: lines.length === 0 ? 0 : markerCount / lines.length,
  };
}

function translationResponseSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['translations'],
    properties: {
      translations: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'text'],
          properties: {
            id: { type: 'string' },
            text: { type: 'string' },
          },
        },
      },
    },
  };
}

function spikeHeaders(config) {
  return {
    'x-spike-scenario': config.scenario ?? 'ok',
    'x-spike-run-id': config.runId ?? 'default',
    'x-spike-latency-ms': String(config.mockLatencyMs ?? 1),
  };
}

function parseRetryAfterMs(value) {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }
  const dateMs = Date.parse(value);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - Date.now()) : null;
}

async function requestGtxBatch(batch, config) {
  const url = new URL('/translate_a/single', config.baseUrl);
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', config.sourceLang ?? 'en');
  url.searchParams.set('tl', config.targetLang ?? 'vi');
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', batch.map((segment) => segment.sourceText).join('\n'));

  const getUrlBytes = Buffer.byteLength(url.toString(), 'utf8');
  const started = performance.now();
  const response = await fetch(url, { headers: spikeHeaders(config) });
  const latencyMs = performance.now() - started;
  if (response.status === 429) {
    return { status: response.status, latencyMs, getUrlBytes, retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')) };
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { status: response.status, latencyMs, getUrlBytes, error: `HTTP ${response.status}` };
  }
  if (!Array.isArray(body) || !Array.isArray(body[0])) {
    return { status: response.status, latencyMs, getUrlBytes, error: 'invalid_gtx_response' };
  }
  const translatedText = body[0].map((part) => (Array.isArray(part) ? part[0] ?? '' : '')).join('');
  const lines = translatedText.length === 0 ? [] : translatedText.split('\n');
  return { status: response.status, latencyMs, getUrlBytes, lines };
}

async function requestOpenAiBatch(batch, config) {
  const url = new URL('/v1/chat/completions', config.baseUrl);
  const items = batch.map((segment) => ({ id: segment.id, text: segment.sourceText }));
  const requestBody = {
    model: config.model ?? 'mock-translation-model',
    messages: [
      {
        role: 'system',
        content: 'Translate each item from English to Vietnamese. Preserve ids exactly. Return only JSON that matches the schema.',
      },
      { role: 'user', content: JSON.stringify({ items }) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'translation_batch',
        strict: true,
        schema: translationResponseSchema(),
      },
    },
  };

  const started = performance.now();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer spike-mock-key',
      ...spikeHeaders(config),
    },
    body: JSON.stringify(requestBody),
  });
  const latencyMs = performance.now() - started;
  if (response.status === 429) {
    return { status: response.status, latencyMs, retryAfterMs: parseRetryAfterMs(response.headers.get('retry-after')) };
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { status: response.status, latencyMs, error: `HTTP ${response.status}` };
  }
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    return { status: response.status, latencyMs, error: 'invalid_openai_response' };
  }
  try {
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed.translations)) {
      return { status: response.status, latencyMs, error: 'invalid_translation_items' };
    }
    return { status: response.status, latencyMs, translations: parsed.translations };
  } catch {
    return { status: response.status, latencyMs, error: 'invalid_translation_json' };
  }
}

function backoffMsForRetry(retryIndex, retryAfterMs, config) {
  if (retryAfterMs !== null && retryAfterMs !== undefined) {
    return retryAfterMs;
  }
  const baseMs = config.backoffBaseMs ?? 250;
  const capMs = config.backoffCapMs ?? 2000;
  return Math.min(capMs, baseMs * 2 ** retryIndex);
}

export function userErrorMessage(provider, status, retryAfterMs) {
  const seconds = Math.ceil((retryAfterMs ?? 30000) / 1000);
  if (status === 429) {
    return provider === 'gtx'
      ? `Google tạm giới hạn (429), thử lại sau ${seconds} giây`
      : `AI tạm giới hạn (429), thử lại sau ${seconds} giây`;
  }
  if (status === 401) {
    return provider === 'gtx' ? 'Google từ chối yêu cầu (HTTP 401)' : 'AI: HTTP 401, key sai';
  }
  return provider === 'gtx' ? `Google dịch lỗi (HTTP ${status})` : `AI dịch lỗi (HTTP ${status})`;
}

export async function translateBatchWithRetries(batch, provider, config) {
  const started = performance.now();
  const maxRetries = config.maxRetries ?? 2;
  const metrics = {
    attempts: 0,
    retries: 0,
    status429: 0,
    backoffMs: 0,
    retryAfterMs: 0,
    attemptLatencyMs: [],
    getUrlBytes: null,
  };

  for (let retryIndex = 0; retryIndex <= maxRetries; retryIndex += 1) {
    const result = provider === 'gtx' ? await requestGtxBatch(batch, config) : await requestOpenAiBatch(batch, config);
    metrics.attempts += 1;
    metrics.attemptLatencyMs.push(result.latencyMs);
    if (typeof result.getUrlBytes === 'number') {
      metrics.getUrlBytes = result.getUrlBytes;
    }

    if (result.status === 429) {
      metrics.status429 += 1;
      metrics.retryAfterMs += result.retryAfterMs ?? 0;
      if (retryIndex === maxRetries) {
        return {
          ...metrics,
          status: result.status,
          durationMs: performance.now() - started,
          error: {
            kind: 'rate_limited',
            userMessage: userErrorMessage(provider, result.status, result.retryAfterMs),
          },
        };
      }
      const backoffMs = backoffMsForRetry(retryIndex, result.retryAfterMs, config);
      metrics.backoffMs += backoffMs;
      metrics.retries += 1;
      await sleep(backoffMs);
      continue;
    }

    if (result.error) {
      return {
        ...metrics,
        status: result.status,
        durationMs: performance.now() - started,
        error: {
          kind: 'http',
          userMessage: userErrorMessage(provider, result.status, null),
          detail: result.error,
        },
      };
    }

    const integrity = provider === 'gtx'
      ? validateGtxLines(batch, result.lines)
      : validateOrderedTranslations(batch, result.translations);
    const translations = provider === 'gtx'
      ? result.lines.map((line) => {
          const marker = extractPositionMarker(line);
          return { id: marker.id, text: marker.text };
        })
      : (Array.isArray(result.translations) ? result.translations : []).filter((translation) => (
          translation
          && typeof translation === 'object'
          && typeof translation.id === 'string'
          && typeof translation.text === 'string'
        ));

    return {
      ...metrics,
      status: result.status,
      durationMs: performance.now() - started,
      integrity,
      translations,
    };
  }

  throw new Error('unreachable retry state');
}

function combineIntegrity(parts) {
  const keys = ['expected', 'returned', 'usable', 'missing', 'duplicate', 'wrongOrder', 'unknown', 'invalid', 'extra', 'incomplete'];
  const totals = Object.fromEntries(keys.map((key) => [key, 0]));
  const nullMetrics = new Set();
  const detection = new Set();
  let valid = true;

  for (const part of parts) {
    if (!part.integrity) {
      totals.incomplete += 1;
      valid = false;
      continue;
    }
    for (const key of keys) {
      const value = part.integrity[key];
      if (value === null || value === undefined) {
        nullMetrics.add(key);
      } else {
        totals[key] += value;
      }
    }
    valid = valid && part.integrity.valid;
    for (const value of Array.isArray(part.integrity.detection) ? part.integrity.detection : [part.integrity.detection]) {
      detection.add(value);
    }
  }

  for (const key of nullMetrics) {
    totals[key] = null;
  }
  if (totals.incomplete !== 0) {
    valid = false;
  }
  return { ...totals, valid, detection: [...detection].sort() };
}

export async function translateSegments(segments, config) {
  const started = performance.now();
  const batches = batchSegments(segments, config.batchSize);
  const batchResults = [];
  const translations = [];
  let successfulRequestsBeforeFirst429 = null;
  let successfulRequests = 0;
  let error = null;

  for (const batch of batches) {
    const result = await translateBatchWithRetries(batch, config.provider, config);
    if (result.status429 > 0 && successfulRequestsBeforeFirst429 === null) {
      successfulRequestsBeforeFirst429 = successfulRequests;
    }
    if (!result.error) {
      successfulRequests += 1;
      translations.push(...result.translations);
    }
    batchResults.push(result);
    if (result.error) {
      error = result.error;
      break;
    }
  }

  const integrity = combineIntegrity(batchResults);
  const serializedTranslations = JSON.stringify(translations);
  return {
    provider: config.provider,
    batchSize: config.batchSize,
    scenario: config.scenario ?? 'ok',
    segmentCount: segments.length,
    batchCount: batches.length,
    completedBatchCount: batchResults.length,
    requestCount: batchResults.length,
    attemptCount: batchResults.reduce((total, result) => total + result.attempts, 0),
    retryCount: batchResults.reduce((total, result) => total + result.retries, 0),
    status429Count: batchResults.reduce((total, result) => total + result.status429, 0),
    successfulRequestsBeforeFirst429,
    backoffMs: batchResults.reduce((total, result) => total + result.backoffMs, 0),
    retryAfterMs: batchResults.reduce((total, result) => total + result.retryAfterMs, 0),
    attemptLatenciesMs: batchResults.flatMap((result) => result.attemptLatencyMs),
    batchLatenciesMs: batchResults.map((result) => result.durationMs),
    getUrlBytes: batchResults.map((result) => result.getUrlBytes).filter((bytes) => Number.isInteger(bytes)),
    wallMs: performance.now() - started,
    integrity,
    translationCount: translations.length,
    translatedChars: translations.reduce((total, translation) => total + translation.text.length, 0),
    outputSha256: createHash('sha256').update(serializedTranslations).digest('hex'),
    error,
    batchResults,
  };
}

function aggregateIntegrityRuns(runs) {
  return combineIntegrity(runs.map((run) => ({ integrity: run.integrity })));
}

function summarizeByteLengths(values) {
  const summary = summarizeLatencies(values);
  return {
    count: summary.count,
    minBytes: roundMilliseconds(summary.minMs),
    p50Bytes: roundMilliseconds(summary.p50Ms),
    p95Bytes: roundMilliseconds(summary.p95Ms),
    maxBytes: roundMilliseconds(summary.maxMs),
    meanBytes: roundMilliseconds(summary.meanMs),
  };
}

async function runBenchmarks(segments, baseUrl, repetitions, mockLatencyMs, scenario = 'ok') {
  const rows = [];
  for (const provider of PROVIDERS) {
    for (const batchSize of BATCH_SIZES) {
      const runs = [];
      for (let repetition = 0; repetition < repetitions; repetition += 1) {
        const result = await translateSegments(segments, {
          provider,
          batchSize,
          baseUrl,
          scenario,
          runId: `benchmark-${scenario}-${provider}-${batchSize}-${repetition}`,
          mockLatencyMs,
          maxRetries: 2,
        });
        runs.push(result);
      }
      const errors = runs.map((run) => run.error).filter(Boolean);
      rows.push({
        provider,
        batchSize,
        repetitions,
        scenario,
        segmentsPerRun: segments.length,
        batchesPerRun: runs[0].batchCount,
        attemptsPerRun: runs[0].attemptCount,
        batchLatencyMs: roundSummary(summarizeLatencies(runs.flatMap((run) => run.batchLatenciesMs))),
        attemptLatencyMs: roundSummary(summarizeLatencies(runs.flatMap((run) => run.attemptLatenciesMs))),
        wallMs: roundSummary(summarizeLatencies(runs.map((run) => run.wallMs))),
        getUrlBytes: summarizeByteLengths(runs.flatMap((run) => run.getUrlBytes)),
        backoffMsTotal: runs.reduce((total, run) => total + run.backoffMs, 0),
        status429Count: runs.reduce((total, run) => total + run.status429Count, 0),
        errorCount: errors.length,
        errors: [...new Set(errors.map((error) => error.userMessage))],
        integrity: aggregateIntegrityRuns(runs),
        translatedChars: runs.at(-1).translatedChars,
        outputSha256: runs.at(-1).outputSha256,
      });
    }
  }
  return rows;
}

async function runIntegrityScenarios(segments, baseUrl, mockLatencyMs) {
  const rows = [];
  for (const provider of PROVIDERS) {
    for (const scenario of INTEGRITY_SCENARIOS) {
      const result = await translateSegments(segments, {
        provider,
        batchSize: 10,
        baseUrl,
        scenario,
        runId: `integrity-${provider}-${scenario}`,
        mockLatencyMs,
        maxRetries: 2,
      });
      rows.push({
        provider,
        scenario,
        batchSize: 10,
        batchCount: result.batchCount,
        integrity: result.integrity,
        translationCount: result.translationCount,
        error: result.error,
      });
    }
  }
  return rows;
}

async function runRateLimitScenarios(segments, baseUrl, mockLatencyMs) {
  const rows = [];
  for (const provider of PROVIDERS) {
    const result = await translateSegments(segments, {
      provider,
      batchSize: 10,
      baseUrl,
      scenario: 'rate-limit-after-3',
      runId: `rate-limit-${provider}`,
      mockLatencyMs,
      maxRetries: 2,
    });
    rows.push({
      provider,
      batchSize: 10,
      batchCount: result.batchCount,
      completedBatchCount: result.completedBatchCount,
      attemptCount: result.attemptCount,
      retryCount: result.retryCount,
      status429Count: result.status429Count,
      successfulRequestsBeforeFirst429: result.successfulRequestsBeforeFirst429,
      backoffMs: roundMilliseconds(result.backoffMs),
      retryAfterMs: roundMilliseconds(result.retryAfterMs),
      wallMs: roundMilliseconds(result.wallMs),
      error: result.error,
    });
  }
  return rows;
}

export function evaluateSpikeResults(results) {
  const failures = [];
  const { repetitions, includeFaultInjection } = results.benchmarkConfig;
  const { segmentCount } = results.fixture;
  const faultBatches = Math.ceil(segmentCount / 10);
  for (const provider of PROVIDERS) {
    for (const batchSize of BATCH_SIZES) {
      if (results.benchmarks.filter(r => r.provider === provider && r.batchSize === batchSize).length !== 1) {
        failures.push(`${provider} batch ${batchSize}: expected one benchmark`);
      }
    }
    if (!includeFaultInjection) continue;
    for (const scenario of INTEGRITY_SCENARIOS) {
      if (results.integrityScenarios.filter(r => r.provider === provider && r.scenario === scenario).length !== 1) {
        failures.push(`${provider} ${scenario}: expected one fault scenario`);
      }
    }
    if (results.rateLimitScenarios.filter(r => r.provider === provider).length !== 1) {
      failures.push(`${provider}: expected one rate-limit scenario`);
    }
  }
  for (const row of results.benchmarks) {
    if (row.errorCount > 0) {
      failures.push(`${row.provider} batch ${row.batchSize}: ${row.errors.join(', ')}`);
    }
    if (row.integrity.valid !== true) {
      failures.push(`${row.provider} batch ${row.batchSize}: clean benchmark integrity invalid`);
    }
    if (row.provider === 'gtx') {
      const expected = Math.ceil(segmentCount / row.batchSize) * repetitions;
      if (row.getUrlBytes?.count !== expected || !(row.getUrlBytes.minBytes > 0)) {
        failures.push(`gtx batch ${row.batchSize}: expected ${expected} GET URL measurements`);
      }
    }
  }
  for (const row of results.integrityScenarios) {
    const counter = row.scenario === 'reorder' ? 'wrongOrder' : row.scenario;
    if (row.error) {
      failures.push(`${row.provider} ${row.scenario}: ${row.error.userMessage}`);
    } else if (row.integrity.valid !== false || row.batchCount !== faultBatches ||
               row.integrity[counter] !== faultBatches) {
      failures.push(`${row.provider} ${row.scenario}: expected one rejected fault per batch`);
    }
  }
  for (const row of results.rateLimitScenarios) {
    if (row.error) {
      failures.push(`${row.provider} rate limit: ${row.error.userMessage}`);
    }
    if (row.batchCount !== faultBatches || row.completedBatchCount !== faultBatches ||
        row.successfulRequestsBeforeFirst429 !== 3 || row.status429Count !== 1 ||
        row.attemptCount !== faultBatches + 1 || row.retryCount !== 1 ||
        row.retryAfterMs !== 1000 || row.backoffMs !== row.retryAfterMs ||
        !Number.isFinite(row.wallMs) || row.wallMs < 900) {
      failures.push(`${row.provider} rate limit: retry scenario did not complete as expected`);
    }
  }
  return { ok: failures.length === 0, failures };
}

export async function runSpike({ repetitions = 5, mockLatencyMs = 1, scenario = 'ok', includeFaultInjection = true } = {}) {
  const fixtureUrl = new URL('./fixture.json', import.meta.url);
  const fixture = JSON.parse(await readFile(fixtureUrl, 'utf8'));
  const segments = fixture.segments;
  const mock = await startMockServer();
  try {
    const benchmarks = await runBenchmarks(segments, mock.baseUrl, repetitions, mockLatencyMs, scenario);
    const integrityScenarios = includeFaultInjection ? await runIntegrityScenarios(segments, mock.baseUrl, mockLatencyMs) : [];
    const rateLimitScenarios = includeFaultInjection ? await runRateLimitScenarios(segments, mock.baseUrl, mockLatencyMs) : [];
    const results = {
      schema: 1,
      generatedAt: new Date().toISOString(),
      offlineOnly: true,
      measurementScope: 'local mock HTTP only; not a provider baseline',
      environment: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        cpus: os.cpus().length,
        loadavg: os.loadavg(),
      },
      fixture: {
        segmentCount: segments.length,
        durationS: fixture.durationS,
        synthetic: true,
        positionMarkers: true,
      },
      benchmarkConfig: {
        repetitions,
        batchSizes: BATCH_SIZES,
        scenario,
        mockLatencyMs,
        maxRetries: 2,
        backoffBaseMs: 250,
        backoffCapMs: 2000,
        includeFaultInjection,
      },
      benchmarks,
      integrityScenarios,
      rateLimitScenarios,
    };
    results.evaluation = evaluateSpikeResults(results);
    return results;
  } finally {
    await mock.close();
  }
}

export async function writeSpikeResults(outputPath, options = {}) {
  const results = await runSpike(options);
  await writeFile(outputPath, `${JSON.stringify(results, null, 2)}\n`);
  return results;
}

function parseCliArgs(argv) {
  const positional = [];
  const options = {};
  for (const argument of argv) {
    if (argument.startsWith('--scenario=')) {
      options.scenario = argument.slice('--scenario='.length);
    } else if (argument.startsWith('--repetitions=')) {
      options.repetitions = Number(argument.slice('--repetitions='.length));
      if (!Number.isInteger(options.repetitions) || options.repetitions < 1) {
        throw new TypeError('--repetitions must be a positive integer');
      }
    } else if (argument === '--skip-fault-injection') {
      options.includeFaultInjection = false;
    } else {
      positional.push(argument);
    }
  }
  return { outputPath: positional[0], options };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const parsed = parseCliArgs(process.argv.slice(2));
  const outputPath = path.resolve(parsed.outputPath ?? new URL('./results.json', import.meta.url).pathname);
  const results = await writeSpikeResults(outputPath, parsed.options);
  console.log(`wrote ${outputPath}`);
  for (const row of results.benchmarks) {
    console.log([
      row.provider,
      `batch=${row.batchSize}`,
      `requests/run=${row.batchesPerRun}`,
      `p50=${row.batchLatencyMs.p50Ms}ms`,
      `p95=${row.batchLatencyMs.p95Ms}ms`,
      `429=${row.status429Count}`,
      `errors=${row.errorCount}`,
      `integrity=${row.integrity.valid ? 'ok' : 'bad'}`,
    ].join(' '));
  }
  console.log(`fixture segments=${results.fixture.segmentCount}, offline mock only`);
  if (!results.evaluation.ok) {
    for (const failure of results.evaluation.failures) {
      console.error(`spike failure: ${failure}`);
    }
    process.exitCode = 1;
  }
}
