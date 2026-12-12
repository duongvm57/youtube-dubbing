import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('prepare lỗi trên thư mục mới giữ nguyên lỗi gốc và không summarize CSV trống', async t => {
  const { dir, deps } = fixture(t);
  deps.prepare = async () => {
    throw Error('prepare gốc không khớp video');
  };

  await assert.rejects(run(dir, deps), /prepare gốc không khớp video/);
  assert.equal(existsSync(join(dir, 'summary.md')), false);
});

test('finally không nuốt lỗi đo gốc khi report cũng không xác minh được dữ liệu', async t => {
  const { dir, deps } = fixture(t);
  deps.measure = async () => {
    const path = join(dir, 'videos.csv');
    writeFileSync(path, readFileSync(path, 'utf8').replace('synthetiV01', 'synthetiX01'));
    throw Error('lỗi gốc trong lúc đo');
  };

  await assert.rejects(run(dir, deps), /lỗi gốc trong lúc đo/);
  assert.match(readFileSync(join(dir, 'summary.md'), 'utf8'), /INCONCLUSIVE/);
});

test('server bị 429 được lưu rồi dừng toàn bộ phiên đo với lý do rõ', async t => {
  const { dir, deps, measurements } = fixture(t);
  const pageRow = {
    status: 'read', error_kind: '', first_cue_latency_ms: 23, next_minute_cue_ready: 'yes',
    seek_timestamp_error_ms: 0, text_cue_count: 7, segment_count: 4, notes: '',
  };
  const serverRow = {
    status: 'track_error', error_kind: '429', first_cue_latency_ms: '', next_minute_cue_ready: '',
    seek_timestamp_error_ms: '', text_cue_count: '', segment_count: '', notes: 'yt-dlp=2026.12.06',
  };
  deps.measure = async (_, __, config) => {
    measurements.push(config);
    return {
      case_id: config.caseId, browser: config.browser, browser_version: config.browserVersion,
      auth: config.auth, sources: { page: { ...pageRow }, server: { ...serverRow } },
    };
  };

  await assert.rejects(run(dir, deps), error => {
    assert.equal(error.code, 'access_blocked');
    assert.equal(error.source, 'server');
    assert.equal(error.blockedBy, '429');
    assert.match(error.message, /nguồn server.*429/);
    return true;
  });
  assert.equal(measurements.length, 1);
  const csv = readFileSync(join(dir, 'measurements.csv'), 'utf8');
  assert.equal((csv.match(/^V01,chrome,synthetic-158,signed_out,page,read,/gm) || []).length, 1);
  assert.equal((csv.match(/^V01,chrome,synthetic-158,signed_out,server,track_error,429,/gm) || []).length, 1);
  assert.equal((csv.match(/,server,track_error,429,/g) || []).length, 1);
});

test('server bị bot-check được lưu rồi dừng toàn bộ phiên đo với lý do rõ', async t => {
  const { dir, deps, measurements } = fixture(t);
  const pageRow = {
    status: 'read', error_kind: '', first_cue_latency_ms: 23, next_minute_cue_ready: 'yes',
    seek_timestamp_error_ms: 0, text_cue_count: 7, segment_count: 4, notes: '',
  };
  const serverRow = {
    status: 'track_error', error_kind: 'other', first_cue_latency_ms: '', next_minute_cue_ready: '',
    seek_timestamp_error_ms: '', text_cue_count: '', segment_count: '', notes: 'yt-dlp=2026.12.06;block=bot',
  };
  deps.measure = async (_, __, config) => {
    measurements.push(config);
    return {
      case_id: config.caseId, browser: config.browser, browser_version: config.browserVersion,
      auth: config.auth, sources: { page: { ...pageRow }, server: { ...serverRow } },
    };
  };

  await assert.rejects(run(dir, deps), error => {
    assert.equal(error.code, 'access_blocked');
    assert.equal(error.source, 'server');
    assert.equal(error.blockedBy, 'bot');
    assert.match(error.message, /nguồn server.*bot-check/);
    return true;
  });
  assert.equal(measurements.length, 1);
  const csv = readFileSync(join(dir, 'measurements.csv'), 'utf8');
  assert.equal((csv.match(/^V01,chrome,synthetic-158,signed_out,server,track_error,other,/gm) || []).length, 1);
  assert.equal((csv.match(/block=bot/g) || []).length, 1);
});

test('page bị bot trước server không nhập cặp và dừng toàn bộ phiên đo', async t => {
  const { dir, deps, measurements } = fixture(t);
  deps.measure = async (_, __, config) => {
    measurements.push(config);
    const error = Error('access_blocked: nguồn page bị chặn (bot-check); dừng toàn bộ phiên đo');
    error.code = 'access_blocked';
    error.source = 'page';
    error.blockedBy = 'bot';
    throw error;
  };

  await assert.rejects(run(dir, deps), error => {
    assert.equal(error.code, 'access_blocked');
    assert.equal(error.source, 'page');
    assert.match(error.message, /nguồn page.*bot-check/);
    return true;
  });
  assert.equal(measurements.length, 1);
  assert.doesNotMatch(readFileSync(join(dir, 'measurements.csv'), 'utf8'), /,read,/);
});

test('report lỗi sau phiên hoàn tất vẫn ném lỗi xác minh khi không có lỗi gốc', async t => {
  const { dir, deps } = fixture(t);
  const prepare = deps.prepare;
  deps.prepare = async (...args) => {
    const result = await prepare(...args);
    const header = 'case_id,browser,browser_version,auth,source,status,error_kind,first_cue_latency_ms,next_minute_cue_ready,seek_timestamp_error_ms,text_cue_count,segment_count,notes';
    const lines = [header];
    for (const browser of ['chrome', 'edge']) {
      for (const auth of ['signed_out', 'signed_in']) {
        for (let index = 1; index <= 15; index += 1) {
          const caseId = `V${String(index).padStart(2, '0')}`;
          for (const source of ['page', 'server']) {
            const finalPair = browser === 'edge' && auth === 'signed_in' && caseId === 'V15';
            const base = [caseId, browser, finalPair ? '' : 'synthetic-158', auth, source];
            if (finalPair) {
              lines.push([...base, '', '', '', '', '', '', '', ''].join(','));
            } else if (caseId === 'V15') {
              lines.push([...base, 'no_track', '', '', '', '', '', '', ''].join(','));
            } else {
              lines.push([...base, 'read', '', 23, 'yes', 0, 7, 4, ''].join(','));
            }
          }
        }
      }
    }
    writeFileSync(join(dir, 'measurements.csv'), `${lines.join('\n')}\n`);
    writeFileSync(join(dir, 'videos.sha256'), createHash('sha256').update(readFileSync(join(dir, 'videos.csv'))).digest('hex'));
    return result;
  };
  const openSession = deps.openSession;
  deps.openSession = async (fixtureBrowser, browser, auth) => {
    const session = await openSession(fixtureBrowser, browser, auth);
    return {
      ...session,
      close: async () => {
        if (browser === 'edge' && auth === 'signed_in') {
          const path = join(dir, 'videos.csv');
          writeFileSync(path, readFileSync(path, 'utf8').replace('synthetiV01', 'synthetiX01'));
        }
        await session.close();
      },
    };
  };

  await assert.rejects(run(dir, deps), /dataset.py/);
  assert.match(readFileSync(join(dir, 'summary.md'), 'utf8'), /INCONCLUSIVE/);
});
