import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import test from 'node:test';
import { launch } from './browser.mjs';

function enoent(message) {
  const error = new Error(message);
  error.code = 'ENOENT';
  return error;
}

function fakeSpawn(state) {
  return (file, args, options) => {
    state.spawnCalls.push({ file, args: [...args], options });
    state.spawned = true;
    const child = new EventEmitter();
    child.unref = () => {
      state.unrefCount += 1;
    };
    queueMicrotask(() => child.emit('spawn'));
    return child;
  };
}

function clockDeps() {
  let clock = 0;
  return {
    now: () => clock,
    sleep: async () => {
      clock += 100;
    },
  };
}

const LINUX_SPECS = Object.freeze({
  chrome: Object.freeze({
    command: 'google-chrome',
    versionOutput: 'Google Chrome 143.0.7499.40\n',
  }),
  edge: Object.freeze({
    command: 'microsoft-edge',
    versionOutput: 'Microsoft Edge 143.0.3650.75\n',
  }),
});

function makeLinuxDeps({
  browser = 'chrome',
  auth = 'signed_in',
  cdpPort = 51111,
  devtoolsExists = false,
  devtoolsBrowserPath = '/devtools/browser/test',
  endpointBrowserPath = devtoolsBrowserPath,
  versionOutput,
  executables,
} = {}) {
  const spec = LINUX_SPECS[browser];
  const executable = path.join('/fake/bin', spec.command);
  const profileFsPath = path.join('/home/test', '.local', 'share', 'dubflow-caption-gate', 'profiles', browser, auth);
  const state = {
    spawned: false,
    spawnCalls: [],
    commandCalls: [],
    mkdirs: [],
    unrefCount: 0,
  };
  const deps = {
    environment: { isWsl: false },
    platform: 'linux',
    homeDir: '/home/test',
    env: { DISPLAY: ':0', PATH: '/fake/bin' },
    access: async (file) => {
      if ((executables || [executable]).includes(file)) {
        return;
      }
      throw enoent(`không có ${file}`);
    },
    mkdir: async (file) => {
      state.mkdirs.push(file);
    },
    readFile: async (file) => {
      if (file === path.join(profileFsPath, 'DevToolsActivePort')) {
        if (!state.spawned && !devtoolsExists) {
          throw enoent('không có DevToolsActivePort');
        }
        return `${cdpPort}\n${devtoolsBrowserPath}\n`;
      }
      throw enoent(`không có ${file}`);
    },
    runCommand: async (file, args) => {
      state.commandCalls.push({ file, args: [...args] });
      if (args.length === 1 && args[0] === '--version') {
        return { stdout: versionOutput === undefined ? spec.versionOutput : versionOutput, stderr: '' };
      }
      throw new Error(`lệnh không mong đợi: ${file} ${args.join(' ')}`);
    },
    spawnProcess: fakeSpawn(state),
    fetchJson: async () => {
      return { webSocketDebuggerUrl: `ws://127.0.0.1:${cdpPort}${endpointBrowserPath}` };
    },
    ...clockDeps(),
  };
  return { deps, state, executable, cdpPort, profileFsPath };
}

function decodePowerShell(args) {
  const index = args.indexOf('-EncodedCommand');
  assert.notEqual(index, -1);
  return Buffer.from(args[index + 1], 'base64').toString('utf16le');
}

const WINDOWS_SPECS = Object.freeze({
  chrome: Object.freeze({
    installPath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    wslInstallPath: '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
    productName: 'Google Chrome',
  }),
  edge: Object.freeze({
    installPath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    wslInstallPath: '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    productName: 'Microsoft Edge',
  }),
});

function makeWslDeps({
  browser = 'chrome',
  auth = 'signed_in',
  cdpPort = 52222,
  existing = false,
  powerShellError = null,
} = {}) {
  const spec = WINDOWS_SPECS[browser];
  const localAppData = 'C:\\Users\\Test\\AppData\\Local';
  const profileWindowsPath = `${localAppData}\\DubflowCaptionGate\\profiles\\${browser}\\${auth}`;
  const profileWslPath = `/mnt/c/Users/Test/AppData/Local/DubflowCaptionGate/profiles/${browser}/${auth}`;
  const browserPath = '/devtools/browser/test';
  const state = {
    spawned: false,
    spawnCalls: [],
    powerShellScripts: [],
    mkdirs: [],
    unrefCount: 0,
  };
  const deps = {
    environment: { isWsl: true },
    platform: 'linux',
    homeDir: '/home/test',
    env: {},
    access: async () => {
      throw new Error('WSL không được tìm executable Linux native');
    },
    mkdir: async (file) => {
      state.mkdirs.push(file);
    },
    readFile: async (file) => {
      if (file === path.join(profileWslPath, 'DevToolsActivePort')) {
        if (!state.spawned && !existing) {
          throw enoent('không có DevToolsActivePort');
        }
        return `${cdpPort}\n${browserPath}\n`;
      }
      throw enoent(`không có ${file}`);
    },
    runCommand: async (file, args) => {
      if (file === 'powershell.exe') {
        if (powerShellError) {
          throw powerShellError;
        }
        const script = decodePowerShell(args);
        state.powerShellScripts.push(script);
        if (script.includes('App Paths')) {
          return {
            stdout: JSON.stringify([{ path: spec.installPath, productName: spec.productName, version: '143.0.7499.40' }]),
            stderr: '',
          };
        }
        if (script.includes('LocalApplicationData')) {
          return { stdout: `${localAppData}\n`, stderr: '' };
        }
        if (script.includes('New-Item')) {
          return { stdout: '', stderr: '' };
        }
        throw new Error(`PowerShell script không mong đợi: ${script}`);
      }
      if (file === 'wslpath') {
        const windowsPath = args[1];
        if (windowsPath === spec.installPath) {
          return { stdout: `${spec.wslInstallPath}\n`, stderr: '' };
        }
        if (windowsPath === profileWindowsPath) {
          return { stdout: `${profileWslPath}\n`, stderr: '' };
        }
        throw new Error(`wslpath không mong đợi: ${windowsPath}`);
      }
      throw new Error(`lệnh không mong đợi: ${file}`);
    },
    spawnProcess: fakeSpawn(state),
    fetchJson: async () => ({ webSocketDebuggerUrl: `ws://127.0.0.1:${cdpPort}${browserPath}` }),
    ...clockDeps(),
  };
  return { deps, state, spec, cdpPort, profileWindowsPath, profileWslPath };
}

test('launch từ chối browser và auth ngoài ma trận trước khi chạm môi trường', async () => {
  await assert.rejects(
    () => launch('chromium', 'signed_in', { runCommand: () => { throw new Error('không được chạy'); } }),
    /browser phải là "chrome" hoặc "edge"/,
  );
  await assert.rejects(
    () => launch('chrome', 'signed-in', { runCommand: () => { throw new Error('không được chạy'); } }),
    /auth phải là "signed_in" hoặc "signed_out"/,
  );
});

test('Linux native thiếu display báo rõ và không tìm hay mở browser', async () => {
  let touched = false;
  const mark = () => {
    touched = true;
    throw new Error('không được chạm môi trường');
  };
  await assert.rejects(
    () => launch('chrome', 'signed_in', {
      environment: { isWsl: false },
      platform: 'linux',
      env: {},
      access: mark,
      runCommand: mark,
      spawnProcess: mark,
    }),
    (error) => error.code === 'DUBFLOW_BROWSER_DISPLAY_MISSING'
      && error.message.includes('DISPLAY')
      && error.message.includes('không đổi sang Chromium'),
  );
  assert.equal(touched, false);
});

test('Linux native mở Chrome và Edge stable với profile riêng và port do browser cấp', async () => {
  for (const browser of ['chrome', 'edge']) {
    const { deps, state, executable, cdpPort, profileFsPath } = makeLinuxDeps({ browser, auth: 'signed_in' });
    const endpoint = await launch(browser, 'signed_in', deps);
    assert.equal(endpoint, `http://127.0.0.1:${cdpPort}`);
    assert.equal(state.spawnCalls.length, 1);
    const call = state.spawnCalls[0];
    assert.equal(call.file, executable);
    assert.equal(call.options.detached, true);
    assert.equal(call.options.stdio, 'ignore');
    assert.ok(call.args.includes(`--user-data-dir=${profileFsPath}`));
    assert.ok(call.args.includes('--remote-debugging-address=127.0.0.1'));
    assert.ok(call.args.includes('--remote-debugging-port=0'));
    assert.ok(!call.args.some((arg) => arg.includes('headless')));
    assert.deepEqual(state.mkdirs, [profileFsPath]);
    assert.equal(state.unrefCount, 1);
    assert.ok(!state.commandCalls.some((command) => command.file === 'powershell.exe'));
  }
});

test('mở lại trên Linux đọc DevToolsActivePort và tái sử dụng browser đúng profile', async () => {
  const { deps, state, cdpPort } = makeLinuxDeps({ devtoolsExists: true, cdpPort: 51112 });
  const endpoint = await launch('chrome', 'signed_in', deps);
  assert.equal(endpoint, `http://127.0.0.1:${cdpPort}`);
  assert.equal(state.spawnCalls.length, 0);
});

test('Linux từ chối Chromium và không dùng nó thay stable', async () => {
  const { deps, state } = makeLinuxDeps({ versionOutput: 'Chromium 143.0.0\n' });
  await assert.rejects(
    () => launch('chrome', 'signed_in', deps),
    (error) => error.code === 'DUBFLOW_BROWSER_BROWSER_NOT_FOUND'
      && error.message.includes('Google Chrome Stable')
      && error.message.includes('không dùng Chromium'),
  );
  assert.equal(state.spawnCalls.length, 0);
});

test('WSL mở browser Windows stable qua PowerShell và trả loopback cho WSL mirrored', async () => {
  for (const browser of ['chrome', 'edge']) {
    const { deps, state, spec, cdpPort, profileWindowsPath } = makeWslDeps({ browser });
    const endpoint = await launch(browser, 'signed_in', deps);
    assert.equal(endpoint, `http://127.0.0.1:${cdpPort}`);
    assert.equal(state.spawnCalls.length, 1);
    const call = state.spawnCalls[0];
    assert.equal(call.file, spec.wslInstallPath);
    assert.ok(call.args.includes(`--user-data-dir=${profileWindowsPath}`));
    assert.ok(call.args.includes('--remote-debugging-address=127.0.0.1'));
    assert.ok(call.args.includes('--remote-debugging-port=0'));
    assert.ok(!call.args.some((arg) => arg.includes('headless')));
    assert.ok(state.powerShellScripts.some((script) => script.includes('App Paths')));
    assert.ok(state.powerShellScripts.some((script) => script.includes('New-Item')));
    assert.deepEqual(state.mkdirs, []);
  }
});

test('mở lại trên WSL nhận browser Windows đúng profile và không spawn thêm', async () => {
  const { deps, state, cdpPort } = makeWslDeps({ browser: 'edge', auth: 'signed_out', existing: true, cdpPort: 52223 });
  const endpoint = await launch('edge', 'signed_out', deps);
  assert.equal(endpoint, `http://127.0.0.1:${cdpPort}`);
  assert.equal(state.spawnCalls.length, 0);
});

test('WSL thiếu powershell.exe báo hướng dẫn rõ và không spawn', async () => {
  const { deps, state } = makeWslDeps({ powerShellError: new Error('spawn powershell.exe ENOENT') });
  await assert.rejects(
    () => launch('chrome', 'signed_in', deps),
    (error) => error.code === 'DUBFLOW_BROWSER_POWERSHELL_FAILED'
      && error.message.includes('powershell.exe')
      && error.message.includes('WSL interop'),
  );
  assert.equal(state.spawnCalls.length, 0);
});

test('CDP không được trả về khi DevToolsActivePort không khớp websocket của endpoint', async () => {
  const { deps, state } = makeLinuxDeps({ endpointBrowserPath: '/devtools/browser/other' });
  await assert.rejects(
    () => launch('chrome', 'signed_in', deps),
    (error) => error.code === 'DUBFLOW_BROWSER_CDP_TIMEOUT' && error.message.includes('không thể loại trừ nhầm profile'),
  );
  assert.equal(state.spawnCalls.length, 1);
});

test('profile Linux tách riêng theo browser và auth', async () => {
  const seen = [];
  for (const [browser, auth, cdpPort] of [
    ['chrome', 'signed_in', 51301],
    ['chrome', 'signed_out', 51302],
    ['edge', 'signed_in', 51303],
    ['edge', 'signed_out', 51304],
  ]) {
    const { deps, state } = makeLinuxDeps({ browser, auth, cdpPort });
    await launch(browser, auth, deps);
    seen.push(state.spawnCalls[0].args.find((arg) => arg.startsWith('--user-data-dir=')));
  }
  assert.equal(new Set(seen).size, 4);
});
