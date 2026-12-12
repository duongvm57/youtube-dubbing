import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './matrix.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'matrix-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const visits = [], measurements = [];
  const deps = {
    launch: async () => 'fixture',
    openSession: async () => ({
      page: {}, version: 'synthetic-158', close: async () => {},
      visit: async (id, spa) => visits.push([id, spa]),
    }),
    prepare: async () => {
      const path = join(dir, 'videos.csv');
      const csv = readFileSync(path, 'utf8').replace(/^(V\d\d),(.+),,$/gm, '$1,$2,syntheti$1,');
      writeFileSync(path, csv);
    },
    measure: async (_, __, config) => {
      measurements.push(config);
      const row = config.caseId === 'V15' ? { status: 'no_track' } : {
        status: 'read', first_cue_latency_ms: 23, next_minute_cue_ready: 'yes',
        seek_timestamp_error_ms: 0, text_cue_count: 7, segment_count: 4,
      };
      return {
        case_id: config.caseId, browser: config.browser, browser_version: config.browserVersion,
        auth: config.auth, sources: { page: { ...row }, server: { ...row } },
      };
    },
  };
  return { deps, dir, visits, measurements };
}

test('tiếp tục SPA sau gián đoạn và nhập đủ 120 hàng một lần', async t => {
  const { dir, deps, visits, measurements } = fixture(t);
  const measure = deps.measure;
  deps.measure = (...args) => {
    if (measurements.length === 2) throw Error('ngắt');
    return measure(...args);
  };
  const report = () => readFileSync(join(dir, 'summary.md'), 'utf8');
  await assert.rejects(run(dir, deps), /ngắt/);
  assert.match(report(), /\*\*INCONCLUSIVE\*\*/);
  deps.measure = measure;
  await run(dir, deps);
  assert.deepEqual(visits.slice(3, 8).map(v => v[1]), [false, true, true, true, true]);
  assert.equal(visits.filter(v => v[1]).length, 18);
  assert.equal(measurements.length, 60);
  assert.match(report(), /\*\*PASS\*\*/);
  await run(dir, { ...deps, launch: () => assert.fail('đã đủ dữ liệu') });
  const path = join(dir, 'videos.csv');
  writeFileSync(path, readFileSync(path, 'utf8').replace('synthetiV01', 'synthetiX01'));
  await assert.rejects(run(dir, deps), /dataset.py/);
  assert.doesNotMatch(report(), /\*\*PASS\*\*/);
  const output = spawnSync('python3', [join(import.meta.dirname, 'dataset.py'), dir, '--report'], { encoding: 'utf8' });
  assert.notEqual(output.status, 0);
  assert.doesNotMatch(output.stdout, /\*\*PASS\*\*/);
});

test('không nhập sai phiên hoặc thiếu metric', async t => {
  const { dir, deps } = fixture(t);
  const measure = deps.measure;
  for (const mutate of [p => { p.auth = 'signed_in'; }, p => { delete p.sources.server.seek_timestamp_error_ms; }]) {
    deps.measure = async (...args) => {
      const result = await measure(...args);
      mutate(result);
      return result;
    };
    await assert.rejects(run(dir, deps), /không khớp|Thiếu số đo/);
    assert.doesNotMatch(readFileSync(join(dir, 'measurements.csv'), 'utf8'), /,read,/);
  }
});

test('đổi video ngay khi đo thì không nhập cặp cho video khác', async t => {
  const { dir, deps } = fixture(t);
  const measure = deps.measure;
  deps.measure = async (...args) => {
    const path = join(dir, 'videos.csv');
    writeFileSync(path, readFileSync(path, 'utf8').replace('synthetiV01', 'synthetiX01'));
    return measure(...args);
  };
  await assert.rejects(run(dir, deps), /dataset.py/);
  assert.doesNotMatch(readFileSync(join(dir, 'measurements.csv'), 'utf8'), /,read,/);
  assert.match(readFileSync(join(dir, 'summary.md'), 'utf8'), /INCONCLUSIVE/);
});
