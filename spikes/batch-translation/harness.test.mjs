import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  batchSegments,
  evaluateSpikeResults,
  translateSegments,
  validateGtxLines,
  validateOrderedTranslations,
} from './harness.mjs';
import { startMockServer } from './mock-server.mjs';

test('evaluation rejects contradictory or incomplete offline evidence', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  assert.deepEqual(evaluateSpikeResults(evidence), { ok: true, failures: [] });
  for (const [name, corrupt] of Object.entries({
    acceptedFault: r => { r.integrityScenarios[0].integrity.valid = true; },
    partialDetection: r => { r.integrityScenarios[0].integrity.missing = 1; },
    noWait: r => { r.rateLimitScenarios[0].wallMs = 3; },
    noRetry: r => { r.rateLimitScenarios[0].retryCount = 0; },
    noBackoff: r => { r.rateLimitScenarios[0].backoffMs = 0; },
    noHeader: r => { r.rateLimitScenarios[0].retryAfterMs = 0; },
    noUrls: r => { r.benchmarks.find(row => row.provider === 'gtx').getUrlBytes.count = 0; },
    missingBenchmark: r => { r.benchmarks.pop(); },
    duplicateFault: r => { r.integrityScenarios[1] = r.integrityScenarios[0]; },
    missingProvider: r => { r.rateLimitScenarios.pop(); },
  })) {
    const copy = structuredClone(evidence);
    corrupt(copy);
    assert.equal(evaluateSpikeResults(copy).ok, false, name);
  }
  evidence.benchmarkConfig.includeFaultInjection = false;
  evidence.integrityScenarios = [];
  evidence.rateLimitScenarios = [];
  assert.equal(evaluateSpikeResults(evidence).ok, true);
});

async function loadFixture() {
  return JSON.parse(await readFile(new URL('./fixture.json', import.meta.url), 'utf8'));
}

function segments(count) {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(4, '0');
    return {
      id: `s${number}`,
      startS: index * 4,
      endS: index * 4 + 3,
      cueIds: [`c${number}`],
      sourceText: `#${number} test sentence ${number}`,
    };
  });
}

test('fixture has about 300 synthetic segments over about twenty minutes', async () => {
  const fixture = await loadFixture();
  assert.equal(fixture.segments.length, 300);
  assert.equal(fixture.kind, 'synthetic-transcript');
  assert.ok(fixture.durationS >= 1140 && fixture.durationS <= 1260);
  assert.ok(fixture.segments.every((segment) => segment.sourceText.includes(`#${segment.id.slice(1)}`)));
});

test('batchSegments covers batch sizes 1, 10, 50, and 100', async () => {
  const fixture = await loadFixture();
  assert.deepEqual(
    [1, 10, 50, 100].map((size) => batchSegments(fixture.segments, size).length),
    [300, 30, 6, 3],
  );
});

test('ordered id validation accepts a complete ordered response', () => {
  const expected = segments(4);
  const result = validateOrderedTranslations(expected, expected.map((segment) => ({ id: segment.id, text: `vi ${segment.id}` })));
  assert.equal(result.valid, true);
  assert.equal(result.missing, 0);
  assert.equal(result.duplicate, 0);
  assert.equal(result.wrongOrder, 0);
  assert.equal(result.unknown, 0);
});

test('ordered id validation rejects empty text and wrong output types', () => {
  const expected = segments(2);
  const missingText = validateOrderedTranslations(expected, [
    { id: 's0001' },
    { id: 's0002', text: 'two' },
  ]);
  assert.equal(missingText.valid, false);
  assert.equal(missingText.invalid, 1);

  assert.equal(validateOrderedTranslations(expected, null).valid, false);
  assert.equal(validateOrderedTranslations(expected, [
    { id: 's0001', text: '' },
    { id: 's0002', text: 42 },
  ]).valid, false);
});

test('same translated text with distinct ids is not a duplicate id', () => {
  const expected = segments(2);
  const result = validateOrderedTranslations(expected, [
    { id: 's0001', text: 'same translation' },
    { id: 's0002', text: 'same translation' },
  ]);
  assert.equal(result.duplicate, 0);
  assert.equal(result.valid, true);
});

test('ordered id validation counts missing duplicate and reordered ids separately', () => {
  const expected = segments(5);
  const missing = validateOrderedTranslations(expected, [
    { id: 's0001', text: 'one' },
    { id: 's0003', text: 'three' },
    { id: 's0004', text: 'four' },
    { id: 's0005', text: 'five' },
  ]);
  assert.equal(missing.missing, 1);
  assert.equal(missing.wrongOrder, 0);

  const duplicate = validateOrderedTranslations(expected, [
    { id: 's0001', text: 'one' },
    { id: 's0001', text: 'one again' },
    { id: 's0002', text: 'two' },
    { id: 's0003', text: 'three' },
    { id: 's0004', text: 'four' },
    { id: 's0005', text: 'five' },
  ]);
  assert.equal(duplicate.duplicate, 1);
  assert.equal(duplicate.missing, 0);

  const reordered = validateOrderedTranslations(expected, [
    { id: 's0002', text: 'two' },
    { id: 's0001', text: 'one' },
    { id: 's0003', text: 'three' },
    { id: 's0004', text: 'four' },
    { id: 's0005', text: 'five' },
  ]);
  assert.equal(reordered.wrongOrder, 1);
  assert.equal(reordered.missing, 0);
});

test('gtx line validation uses position markers when the response preserves them', () => {
  const expected = segments(4);
  const orderedLines = expected.map((segment) => `vi: #${segment.id.slice(1)} translated`);
  assert.equal(validateGtxLines(expected, orderedLines).valid, true);

  const reorderedLines = [orderedLines[1], orderedLines[0], orderedLines[2], orderedLines[3]];
  const result = validateGtxLines(expected, reorderedLines);
  assert.equal(result.detection, 'position-marker');
  assert.equal(result.wrongOrder, 1);
});

test('gtx validation rejects empty lines and lost position markers', () => {
  const leadCase = validateGtxLines([{ id: 's0001' }, { id: 's0002' }], ['#0002 text', '']);
  assert.equal(leadCase.valid, false);
  assert.ok(leadCase.invalid > 0);

  const expected = segments(2);
  const partial = validateGtxLines(expected, ['#0001 first', 'second without marker']);
  assert.equal(partial.valid, false);
  assert.equal(partial.wrongOrder, null);
  assert.equal(partial.unknown, null);
  assert.equal(validateGtxLines(expected, ['first without marker', 'second without marker']).valid, false);
  assert.equal(validateGtxLines(expected, null).valid, false);
});

test('gtx repeated translation text with distinct markers is not a duplicate id', () => {
  const expected = segments(2);
  const result = validateGtxLines(expected, [
    'vi: #0001 same translation',
    'vi: #0002 same translation',
  ]);
  assert.equal(result.duplicate, 0);
  assert.equal(result.valid, true);
});

test('openai mock translation preserves all ids in a clean batch', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(20), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'ok',
      runId: 'test-openai-ok',
      mockLatencyMs: 0,
    });
    assert.equal(result.error, null);
    assert.equal(result.batchCount, 2);
    assert.equal(result.translationCount, 20);
    assert.equal(result.integrity.valid, true);
    assert.equal(result.translatedChars > 0, true);
  } finally {
    await mock.close();
  }
});

test('gtx mock translation validates line batches through position markers', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(20), {
      provider: 'gtx',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'ok',
      runId: 'test-gtx-ok',
      mockLatencyMs: 0,
    });
    assert.equal(result.error, null);
    assert.equal(result.integrity.valid, true);
    assert.equal(result.integrity.detection.includes('position-marker'), true);
  } finally {
    await mock.close();
  }
});

test('integrity scenarios surface missing duplicate and reordered responses', async () => {
  const mock = await startMockServer();
  try {
    const missing = await translateSegments(segments(20), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'missing',
      runId: 'test-openai-missing',
      mockLatencyMs: 0,
    });
    assert.equal(missing.integrity.missing, 2);

    const duplicate = await translateSegments(segments(20), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'duplicate',
      runId: 'test-openai-duplicate',
      mockLatencyMs: 0,
    });
    assert.equal(duplicate.integrity.duplicate, 2);

    const reordered = await translateSegments(segments(20), {
      provider: 'gtx',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'reorder',
      runId: 'test-gtx-reorder',
      mockLatencyMs: 0,
    });
    assert.equal(reordered.integrity.wrongOrder, 2);
  } finally {
    await mock.close();
  }
});

test('invalid OpenAI items do not crash translation aggregation', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(10), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'invalid-items',
      runId: 'test-openai-invalid-items',
      mockLatencyMs: 0,
    });
    assert.equal(result.error, null);
    assert.equal(result.integrity.valid, false);
    assert.ok(result.integrity.invalid > 0);
    assert.ok(Number.isFinite(result.translatedChars));
  } finally {
    await mock.close();
  }
});

test('malformed OpenAI translation payload is incomplete instead of crashing', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(10), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'invalid-shape',
      runId: 'test-openai-invalid-shape',
      mockLatencyMs: 0,
    });
    assert.equal(result.error?.detail, 'invalid_translation_items');
    assert.equal(result.integrity.valid, false);
    assert.ok(result.integrity.incomplete > 0);
    assert.ok(Number.isFinite(result.translatedChars));
  } finally {
    await mock.close();
  }
});

test('aggregation preserves null order metrics when markers are incomplete', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(20), {
      provider: 'gtx',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'drop-marker',
      runId: 'test-gtx-drop-marker',
      mockLatencyMs: 0,
    });
    assert.equal(result.error, null);
    assert.equal(result.integrity.valid, false);
    assert.equal(result.integrity.wrongOrder, null);
    assert.equal(result.integrity.unknown, null);
  } finally {
    await mock.close();
  }
});

test('gtx records actual GET URL byte length for each batch', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(100), {
      provider: 'gtx',
      batchSize: 50,
      baseUrl: mock.baseUrl,
      scenario: 'ok',
      runId: 'test-gtx-url-bytes',
      mockLatencyMs: 0,
    });
    assert.equal(result.error, null);
    assert.equal(result.getUrlBytes.length, 2);
    assert.ok(result.getUrlBytes.every((bytes) => Number.isInteger(bytes) && bytes > 1000));
  } finally {
    await mock.close();
  }
});

test('HTTP errors make integrity incomplete instead of valid', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(10), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'http-500',
      runId: 'test-openai-http-500',
      mockLatencyMs: 0,
    });
    assert.equal(result.error.kind, 'http');
    assert.equal(result.integrity.valid, false);
    assert.equal(result.integrity.incomplete, 1);
  } finally {
    await mock.close();
  }
});

test('exhausted 429 retries make integrity incomplete instead of valid', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(10), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'always-429',
      runId: 'test-openai-always-429',
      mockLatencyMs: 0,
      maxRetries: 1,
    });
    assert.equal(result.error.kind, 'rate_limited');
    assert.equal(result.attemptCount, 2);
    assert.equal(result.integrity.valid, false);
    assert.equal(result.integrity.incomplete, 1);
  } finally {
    await mock.close();
  }
});

test('CLI exits nonzero when provider errors make the spike unsuccessful', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'batch-translation-spike-'));
  try {
    const outputPath = path.join(directory, 'results.json');
    const run = spawnSync(process.execPath, [
      'spikes/batch-translation/harness.mjs',
      outputPath,
      '--scenario=http-500',
      '--repetitions=1',
      '--skip-fault-injection',
    ], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    const results = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.ok(results.benchmarks.some((row) => row.errorCount > 0));
    assert.ok(results.benchmarks.some((row) => row.integrity.valid === false));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('429 responses use Retry-After backoff and then succeed', async () => {
  const mock = await startMockServer();
  try {
    const result = await translateSegments(segments(40), {
      provider: 'openai',
      batchSize: 10,
      baseUrl: mock.baseUrl,
      scenario: 'rate-limit-after-3',
      runId: 'test-openai-rate-limit',
      mockLatencyMs: 0,
      maxRetries: 2,
    });
    assert.equal(result.error, null);
    assert.equal(result.successfulRequestsBeforeFirst429, 3);
    assert.equal(result.status429Count, 1);
    assert.equal(result.retryCount, 1);
    assert.equal(result.attemptCount, 5);
    assert.equal(result.backoffMs, 1000);
    assert.ok(result.wallMs >= 900, `expected real backoff wait, got ${result.wallMs}ms`);
    assert.equal(result.translationCount, 40);
  } finally {
    await mock.close();
  }
});
