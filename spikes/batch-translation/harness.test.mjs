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

function evidenceWithRepetitions(evidence, repetitions) {
  const copy = structuredClone(evidence);
  delete copy.benchmarkConfig.evaluationMode;
  copy.benchmarkConfig.repetitions = repetitions;
  for (const row of copy.benchmarks) {
    const measurementCount = row.batchesPerRun * repetitions;
    row.repetitions = repetitions;
    row.batchLatencyMs.count = measurementCount;
    row.attemptLatencyMs.count = measurementCount;
    row.wallMs.count = repetitions;
    row.getUrlBytes.count = row.provider === 'gtx' ? measurementCount : 0;
    row.integrity.expected = row.segmentsPerRun * repetitions;
    row.integrity.returned = row.segmentsPerRun * repetitions;
    row.integrity.usable = row.segmentsPerRun * repetitions;
  }
  return copy;
}

test('evaluation rejects malformed evidence instead of throwing', () => {
  for (const malformed of [null, undefined, 42, {}, { benchmarkConfig: null, fixture: null }]) {
    const evaluation = evaluateSpikeResults(malformed);
    assert.equal(evaluation.ok, false);
    assert.ok(evaluation.failures.length > 0);
  }
});

test('completion evaluation rejects contradictory or incomplete offline evidence', async () => {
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
    missingBatchLatency: r => { delete r.benchmarks[0].batchLatencyMs; },
    missingWallLatency: r => { delete r.benchmarks[0].wallMs; },
    missingP50: r => { delete r.benchmarks[0].batchLatencyMs.p50Ms; },
    missingP95: r => { delete r.benchmarks[0].batchLatencyMs.p95Ms; },
    wrongLatencyCount: r => { r.benchmarks[0].batchLatencyMs.count = 1; },
    percentileBelowMin: r => { r.benchmarks[0].batchLatencyMs.p95Ms = 0; },
    meanAboveMax: r => { r.benchmarks[0].wallMs.meanMs = 1e10; },
    urlMaxBelowMin: r => { r.benchmarks[0].getUrlBytes.maxBytes = 1; },
    wrongRepetitions: r => { r.benchmarks[0].repetitions += 1; },
    missingMaxRetries: r => { delete r.benchmarkConfig.maxRetries; },
    insufficientMaxRetries: r => { r.benchmarkConfig.maxRetries = 0; },
    nonzeroStatus429: r => { r.benchmarks[0].status429Count = 1; },
    nonzeroBackoff: r => { r.benchmarks[0].backoffMsTotal = 250; },
    wrongSegmentCount: r => { r.benchmarks[0].segmentsPerRun += 1; },
    wrongBatchCount: r => { r.benchmarks[0].batchesPerRun += 1; },
    objectSegmentCount: r => { r.benchmarks[0].segmentsPerRun = { toString: 0 }; },
    objectProvider: r => { r.benchmarks[0].provider = { toString: 0 }; },
    objectFaultProvider: r => { r.integrityScenarios[0].provider = { toString: 0 }; },
    evaluationModeMismatch: r => { r.benchmarkConfig.evaluationMode = 'smoke'; },
    wrongFaultTranslationCount: r => { r.integrityScenarios[0].translationCount = 999999; },
    errorsWithoutCount: r => { r.benchmarks[0].errors = ['forced failure']; },
    faultBatchSize: r => { r.integrityScenarios[0].batchSize = 1; },
    rateBatchSize: r => { r.rateLimitScenarios[0].batchSize = 1; },
    skippedFaultEvidence: r => {
      r.benchmarkConfig.includeFaultInjection = false;
      r.integrityScenarios = [];
      r.rateLimitScenarios = [];
    },
    missingIntegrity: r => { delete r.benchmarks[0].integrity; },
    contradictoryIntegrity: r => { r.benchmarks[0].integrity.missing = 1; },
    nonFiniteLatency: r => { r.benchmarks[0].batchLatencyMs.p50Ms = Number.NaN; },
    nullBenchmarkRow: r => { r.benchmarks[0] = null; },
    nullRateRow: r => { r.rateLimitScenarios[0] = null; },
    extraBenchmarkRow: r => { r.benchmarks.push(structuredClone(r.benchmarks[0])); },
    extraFaultRow: r => { r.integrityScenarios.push(structuredClone(r.integrityScenarios[0])); },
  })) {
    const copy = structuredClone(evidence);
    corrupt(copy);
    const evaluation = evaluateSpikeResults(copy);
    assert.equal(evaluation.ok, false, name);
    assert.ok(evaluation.failures.length > 0, name);
  }
});

function replaceAtPath(value, path, replacement) {
  let target = value;
  for (const key of path.slice(0, -1)) {
    target = target[key];
  }
  target[path.at(-1)] = replacement;
}

function collectPropertyPaths(value, path = [], paths = []) {
  if (value === null || typeof value !== 'object') {
    return paths;
  }
  for (const key of Object.keys(value)) {
    const childPath = [...path, key];
    paths.push(childPath);
    collectPropertyPaths(value[key], childPath, paths);
  }
  return paths;
}

function evaluationVariants(evidence) {
  const smoke = structuredClone(evidence);
  smoke.benchmarkConfig.includeFaultInjection = false;
  smoke.benchmarkConfig.evaluationMode = 'smoke';
  smoke.integrityScenarios = [];
  smoke.rateLimitScenarios = [];

  const negative = structuredClone(smoke);
  negative.benchmarkConfig.scenario = 'http-500';
  for (const row of negative.benchmarks) {
    row.scenario = 'http-500';
    row.errorCount = row.repetitions;
    row.errors = [row.provider === 'gtx' ? 'Google dịch lỗi (HTTP 500)' : 'AI dịch lỗi (HTTP 500)'];
    row.integrity.valid = false;
    row.integrity.incomplete = 1;
  }

  return [
    { name: 'full', mode: 'completion', value: evidence },
    { name: 'smoke', mode: 'smoke', value: smoke },
    { name: 'negative', mode: 'smoke', value: negative },
  ];
}

test('completion requires at least five repetitions while shorter evidence stays smoke', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  for (const repetitions of [1, 4]) {
    const unlabeled = evidenceWithRepetitions(evidence, repetitions);
    assert.equal(evaluateSpikeResults(unlabeled, { mode: 'smoke' }).ok, true, `${repetitions} smoke repetitions`);

    const completionEvaluation = evaluateSpikeResults(unlabeled);
    assert.equal(completionEvaluation.ok, false, `${repetitions} repetition completion`);
    assert.ok(completionEvaluation.failures.some((failure) => failure.includes('repetitions')));
  }
  for (const repetitions of [5, 6]) {
    const completion = evidenceWithRepetitions(evidence, repetitions);
    assert.deepEqual(evaluateSpikeResults(completion), { ok: true, failures: [] }, `${repetitions} completion repetitions`);
  }
});

test('short smoke still validates requested fault and rate-limit evidence', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  const smoke = evidenceWithRepetitions(evidence, 1);
  assert.equal(evaluateSpikeResults(smoke, { mode: 'smoke' }).ok, true);
  for (const [name, mutate] of [
    ['accepted fault', r => { r.integrityScenarios[0].integrity.valid = true; }],
    ['missing retry', r => { r.rateLimitScenarios[0].retryCount = 0; }],
  ]) {
    const copy = structuredClone(smoke);
    mutate(copy);
    const evaluation = evaluateSpikeResults(copy, { mode: 'smoke' });
    assert.equal(evaluation.ok, false, name);
    assert.ok(evaluation.failures.length > 0, name);
  }
});

test('completion requires declared maxRetries to cover observed retries', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  for (const [name, mutate] of [
    ['missing', r => { delete r.benchmarkConfig.maxRetries; }],
    ['insufficient', r => { r.benchmarkConfig.maxRetries = 0; }],
  ]) {
    const copy = structuredClone(evidence);
    mutate(copy);
    const evaluation = evaluateSpikeResults(copy);
    assert.equal(evaluation.ok, false, name);
    assert.ok(evaluation.failures.some((failure) => failure.includes('maxRetries')), name);
  }

  const sufficient = structuredClone(evidence);
  sufficient.benchmarkConfig.maxRetries = 1;
  assert.deepEqual(evaluateSpikeResults(sufficient), { ok: true, failures: [] });
});

test('clean completion and smoke reject contradictory retry counters', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  const smoke = structuredClone(evidence);
  smoke.benchmarkConfig.includeFaultInjection = false;
  smoke.benchmarkConfig.evaluationMode = 'smoke';
  smoke.integrityScenarios = [];
  smoke.rateLimitScenarios = [];
  for (const variant of [
    { name: 'completion', mode: 'completion', value: evidence },
    { name: 'smoke', mode: 'smoke', value: smoke },
  ]) {
    for (const [name, mutate] of [
      ['status429Count', r => { r.benchmarks[0].status429Count = 1; }],
      ['backoffMsTotal', r => { r.benchmarks[0].backoffMsTotal = 250; }],
    ]) {
      const copy = structuredClone(variant.value);
      mutate(copy);
      const evaluation = evaluateSpikeResults(copy, { mode: variant.mode });
      assert.equal(evaluation.ok, false, `${variant.name}/${name}`);
      assert.ok(evaluation.failures.length > 0, `${variant.name}/${name}`);
    }
  }
});

test('negative smoke rejects impossible retry evidence without fault injection', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  const { value, mode } = evaluationVariants(evidence).find(variant => variant.name === 'negative');
  assert.equal(evaluateSpikeResults(value, { mode }).ok, true);
  for (const [scenario, maxRetries, backoffMsTotal] of [
    ['http-500', 0, 1000],
    ['http-500', 2, 0],
    ['http-500', 2, 1000],
    ['always-429', 0, 1000],
  ]) {
    const copy = structuredClone(value);
    Object.assign(copy.benchmarkConfig, { scenario, maxRetries });
    for (const row of copy.benchmarks) row.scenario = scenario;
    Object.assign(copy.benchmarks[0], { status429Count: 1, backoffMsTotal });
    const result = evaluateSpikeResults(copy, { mode });
    assert.equal(result.ok, false);
    assert.ok(result.failures.some(message => /status429Count|backoffMsTotal/.test(message)));
  }
});

test('evaluation accepts missing evaluationMode and reports malformed label', async () => {
  const storedEvidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  delete storedEvidence.benchmarkConfig.evaluationMode;
  assert.deepEqual(evaluateSpikeResults(storedEvidence), { ok: true, failures: [] });

  const malformed = structuredClone(storedEvidence);
  malformed.benchmarkConfig.evaluationMode = { toString: 0 };
  const malformedEvaluation = evaluateSpikeResults(malformed);
  assert.equal(malformedEvaluation.ok, false);
  assert.ok(malformedEvaluation.failures.some((failure) => failure.includes('evaluationMode')));
});

test('evaluation validates malformed numeric and error groups before use', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  const objectValue = { toString: 0 };
  const mutations = [
    ['benchmarkConfig.maxRetries', r => { r.benchmarkConfig.maxRetries = objectValue; }],
    ['getUrlBytes.count', r => { r.benchmarks[0].getUrlBytes.count = objectValue; }],
    ['getUrlBytes.minBytes', r => { r.benchmarks[0].getUrlBytes.minBytes = objectValue; }],
    ['errorCount', r => { r.benchmarks[0].errorCount = objectValue; }],
    ['errors entry object', r => { r.benchmarks[0].errors[0] = objectValue; }],
    ['errors entry null', r => { r.benchmarks[0].errors[0] = null; }],
    ['integrity.incomplete', r => { r.benchmarks[0].integrity.incomplete = objectValue; }],
  ];
  for (const variant of evaluationVariants(evidence)) {
    for (const [name, mutate] of mutations) {
      const copy = structuredClone(variant.value);
      mutate(copy);
      const evaluation = evaluateSpikeResults(copy, { mode: variant.mode });
      assert.equal(evaluation.ok, false, `${variant.name}/${name}`);
      assert.ok(evaluation.failures.length > 0, `${variant.name}/${name}`);
    }
  }
});

test('evaluation scan of object-valued JSON fields never throws', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  for (const variant of evaluationVariants(evidence)) {
    for (const propertyPath of collectPropertyPaths(variant.value)) {
      const copy = structuredClone(variant.value);
      replaceAtPath(copy, propertyPath, { toString: 0 });
      assert.doesNotThrow(
        () => evaluateSpikeResults(copy, { mode: variant.mode }),
        undefined,
        `${variant.name}/${propertyPath.join('.')}`,
      );
    }
  }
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

test('smoke evaluation rejects dirty clean smoke and wrong negative errors', async () => {
  const evidence = JSON.parse(await readFile(new URL('./results.json', import.meta.url), 'utf8'));
  const smoke = structuredClone(evidence);
  smoke.benchmarkConfig.includeFaultInjection = false;
  smoke.benchmarkConfig.evaluationMode = 'smoke';
  smoke.integrityScenarios = [];
  smoke.rateLimitScenarios = [];
  assert.equal(evaluateSpikeResults(smoke, { mode: 'smoke' }).ok, true);

  const dirtySmoke = structuredClone(smoke);
  dirtySmoke.benchmarks[0].errorCount = 1;
  dirtySmoke.benchmarks[0].errors = ['AI dịch lỗi (HTTP 500)'];
  assert.equal(evaluateSpikeResults(dirtySmoke, { mode: 'smoke' }).ok, false);

  const wrongNegative = structuredClone(smoke);
  wrongNegative.benchmarkConfig.scenario = 'http-500';
  for (const row of wrongNegative.benchmarks) {
    row.scenario = 'http-500';
    row.errorCount = row.repetitions;
    row.errors = [row.provider === 'gtx' ? 'Google dịch lỗi (HTTP 401)' : 'AI dịch lỗi (HTTP 401)'];
    row.integrity.valid = false;
    row.integrity.incomplete = 1;
  }
  assert.equal(evaluateSpikeResults(wrongNegative, { mode: 'smoke' }).ok, false);

  const spoofedNegative = structuredClone(wrongNegative);
  spoofedNegative.benchmarks[0].errors = ['AI dịch lỗi (HTTP 5000)'];
  assert.equal(evaluateSpikeResults(spoofedNegative, { mode: 'smoke' }).ok, false);
});

test('CLI labels a one-repetition fault-injected run as smoke', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'batch-translation-spike-'));
  try {
    const outputPath = path.join(directory, 'results.json');
    const run = spawnSync(process.execPath, [
      'spikes/batch-translation/harness.mjs',
      outputPath,
      '--repetitions=1',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const results = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.equal(results.benchmarkConfig.evaluationMode, 'smoke');
    assert.equal(results.evaluation.ok, true);
    assert.equal(results.integrityScenarios.length, 6);
    assert.equal(results.rateLimitScenarios.length, 2);
    assert.equal(evaluateSpikeResults(results, { mode: 'smoke' }).ok, true);
    assert.equal(evaluateSpikeResults(results).ok, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('negative CLI smoke records expected HTTP failure evidence without completion gate', async () => {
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
    assert.equal(run.status, 0, run.stderr);
    const results = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.equal(results.benchmarkConfig.evaluationMode, 'smoke');
    assert.equal(results.evaluation.ok, true);
    assert.ok(results.benchmarks.every((row) => row.errorCount === 1));
    assert.ok(results.benchmarks.every((row) => row.integrity.valid === false));
    assert.ok(results.benchmarks.every((row) => row.integrity.incomplete > 0));
    assert.equal(evaluateSpikeResults(results).ok, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('clean CLI smoke without fault injection is not completion evidence', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'batch-translation-spike-'));
  try {
    const outputPath = path.join(directory, 'results.json');
    const run = spawnSync(process.execPath, [
      'spikes/batch-translation/harness.mjs',
      outputPath,
      '--repetitions=1',
      '--skip-fault-injection',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const results = JSON.parse(await readFile(outputPath, 'utf8'));
    assert.equal(results.benchmarkConfig.evaluationMode, 'smoke');
    assert.equal(results.evaluation.ok, true);
    assert.equal(evaluateSpikeResults(results).ok, false);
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
