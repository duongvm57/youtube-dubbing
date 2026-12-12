import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { accessBlockedError } from './measure.mjs';

const python = (file, ...args) => execFileSync('python3', [join(import.meta.dirname, file), ...args],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

function save(directory, config, result, position) {
  if (result.case_id !== config.caseId || result.auth !== config.auth ||
      result.browser !== config.browser || result.browser_version !== config.browserVersion)
    throw Error('Kết quả không khớp phiên đo.');
  for (const source of ['page', 'server']) {
    const row = result.sources[source];
    if (!row?.status || (row.status === 'read' &&
        ['first_cue_latency_ms', 'next_minute_cue_ready', 'seek_timestamp_error_ms',
          'text_cue_count', 'segment_count'].some(key => row[key] == null || row[key] === '')))
      throw Error('Thiếu số đo ' + source + ', chưa nhập cặp này. Kiểm tra tab player.');
    if (position) row.notes = [row.notes, 'spa=' + position].filter(Boolean).join(';');
  }
  const path = join(directory, 'case.json');
  writeFileSync(path, JSON.stringify(result), { mode: 0o600 });
  python('dataset.py', directory, '--import');
}

export async function run(directory, { launch, openSession, prepare, measure }) {
  const schedule = () => JSON.parse(python('dataset.py', directory));
  const open = async (browser, auth) => openSession(await launch(browser, auth), browser, auth);
  let primaryError;
  try {
    if (!schedule()) {
      const session = await open('chrome', 'signed_out');
      try {
        await prepare(session.page, directory);
      } finally {
        await session.close();
      }
    }
    for (const { browser, auth } of schedule()) {
      const { cases, version } = schedule().find(s => s.browser === browser && s.auth === auth);
      if (cases.every(c => c.done)) continue;
      console.log(browser, auth);
      const session = await open(browser, auth);
      try {
        if (version && version !== session.version) throw Error('Phiên bản trình duyệt đã đổi.');
        const chain = cases.filter(c => !c.tags.includes('shorts')).slice(0, 5);
        if (chain.length < 5) throw Error('Cần 5 video thường để đo SPA.');
        const replay = chain.some(c => !c.done);
        for (const item of [...chain, ...cases.filter(c => !chain.includes(c))]) {
          const position = chain.indexOf(item) + 1;
          if (item.done && !(position && replay)) continue;
          console.log(browser, auth, item.caseId);
          await session.visit(item.videoId, position > 1);
          if (item.done) continue;
          const config = { ...item, browser, auth, browserVersion: session.version };
          const result = await measure(session.page, directory, config);
          const pageBlockError = accessBlockedError('page', result?.sources?.page);
          if (pageBlockError && !result?.sources?.server) throw pageBlockError;
          save(directory, config, result, position);
          if (pageBlockError) throw pageBlockError;
          const serverBlockError = accessBlockedError('server', result?.sources?.server);
          if (serverBlockError) throw serverBlockError;
        }
      } finally {
        await session.close();
      }
    }
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    if (existsSync(join(directory, 'videos.sha256'))) {
      const summary = join(directory, 'summary.md');
      const inconclusive = '**INCONCLUSIVE**. Không xác minh được bộ dữ liệu.\n';
      writeFileSync(summary, inconclusive);
      let reportError;
      try {
        const report = python('dataset.py', directory, '--report');
        writeFileSync(summary, report);
        console.log(report.split('## Ngưỡng')[0]);
      } catch (error) {
        reportError = error;
      }
      if (reportError && !primaryError) throw reportError;
    }
  }
}

if (process.argv[1] === import.meta.filename) {
  const { launch } = await import('./browser.mjs');
  const { openSession } = await import('./session.mjs');
  const { prepare } = await import('./samples.mjs');
  const { measure } = await import('./measure.mjs');
  try {
    await run(join(import.meta.dirname, 'local/matrix'), { launch, openSession, prepare, measure });
  } catch (error) {
    console.error('Đã dừng.', error.message.split('\n')[0].replace(/https?:\S+/g, '[URL]'));
    process.exitCode = 1;
  }
}
