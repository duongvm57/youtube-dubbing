import { execFile, spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BROWSER_LABELS = Object.freeze({
  chrome: 'Google Chrome Stable',
  edge: 'Microsoft Edge Stable',
});

const LINUX_CANDIDATES = Object.freeze({
  chrome: Object.freeze({
    commands: Object.freeze(['google-chrome', 'google-chrome-stable']),
    paths: Object.freeze([
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/opt/google/chrome/chrome',
    ]),
  }),
  edge: Object.freeze({
    commands: Object.freeze(['microsoft-edge', 'microsoft-edge-stable']),
    paths: Object.freeze([
      '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable',
      '/opt/microsoft/msedge/microsoft-edge',
    ]),
  }),
});

const WINDOWS_CANDIDATES = Object.freeze({
  chrome: Object.freeze({
    exeName: 'chrome.exe',
    productName: 'google chrome',
    registryKeys: Object.freeze([
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe',
      'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe',
    ]),
    paths: Object.freeze([
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ]),
  }),
  edge: Object.freeze({
    exeName: 'msedge.exe',
    productName: 'microsoft edge',
    registryKeys: Object.freeze([
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe',
      'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe',
    ]),
    paths: Object.freeze([
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ]),
  }),
});

function launcherError(code, message) {
  const error = new Error(message);
  error.code = `DUBFLOW_BROWSER_${code}`;
  return error;
}

function targetSpec(browser, auth) {
  if (!Object.hasOwn(BROWSER_LABELS, browser)) {
    throw launcherError('INVALID_BROWSER', `browser phải là "chrome" hoặc "edge", nhận ${JSON.stringify(browser)}`);
  }
  if (auth !== 'signed_in' && auth !== 'signed_out') {
    throw launcherError('INVALID_AUTH', `auth phải là "signed_in" hoặc "signed_out", nhận ${JSON.stringify(auth)}`);
  }
  return { browser, auth, label: BROWSER_LABELS[browser] };
}

function defaultRunCommand(file, args, { timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = String(stdout || '');
        error.stderr = String(stderr || '');
        reject(error);
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function defaultFetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultDependencies() {
  return {
    env: process.env,
    platform: process.platform,
    homeDir: os.homedir(),
    access,
    mkdir,
    readFile,
    runCommand: defaultRunCommand,
    spawnProcess: spawn,
    fetchJson: defaultFetchJson,
    sleep: defaultSleep,
    now: () => Date.now(),
  };
}

async function detectEnvironment(deps) {
  if (deps.platform !== 'linux') {
    throw launcherError(
      'UNSUPPORTED_PLATFORM',
      `Bộ mở browser của spike chỉ hỗ trợ Linux desktop native hoặc WSL mirrored, nhận platform ${JSON.stringify(deps.platform)}`,
    );
  }
  let osRelease = '';
  try {
    osRelease = await deps.readFile('/proc/sys/kernel/osrelease', 'utf8');
  } catch {
    osRelease = '';
  }
  return {
    isWsl: /microsoft|wsl/i.test(osRelease) || typeof deps.env.WSL_DISTRO_NAME === 'string',
  };
}

function requireLinuxDisplay(env) {
  const hasDisplay = Boolean(String(env.DISPLAY || '').trim() || String(env.WAYLAND_DISPLAY || '').trim());
  if (!hasDisplay) {
    throw launcherError(
      'DISPLAY_MISSING',
      'Không thể mở Chrome/Edge có giao diện trên Linux native vì thiếu DISPLAY và WAYLAND_DISPLAY. Chạy trong phiên Linux desktop thật, hoặc chạy từ WSL mirrored để mở browser Windows. Spike không đổi sang Chromium hoặc headless.',
    );
  }
}

function stableVersionFromOutput(browser, output) {
  const firstLine = String(output || '').trim().split(/\r?\n/, 1)[0].trim();
  const pattern = browser === 'chrome'
    ? /^Google Chrome (\d+\.\d+\.\d+(?:\.\d+)?)$/
    : /^Microsoft Edge (\d+\.\d+\.\d+(?:\.\d+)?)$/;
  const match = firstLine.match(pattern);
  return match ? match[1] : null;
}

async function canExecute(deps, file) {
  try {
    await deps.access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function linuxExecutableCandidates(browser, deps) {
  const spec = LINUX_CANDIDATES[browser];
  const seen = new Set();
  const candidates = [];
  const add = async (candidate) => {
    if (!candidate || seen.has(candidate)) {
      return;
    }
    seen.add(candidate);
    if (await canExecute(deps, candidate)) {
      candidates.push(candidate);
    }
  };
  const pathDirs = String(deps.env.PATH || '').split(':').filter(Boolean);
  for (const command of spec.commands) {
    for (const directory of pathDirs) {
      await add(path.join(directory, command));
    }
  }
  for (const absolutePath of spec.paths) {
    await add(absolutePath);
  }
  return candidates;
}

function browserNotFoundError(browser, detail) {
  const label = BROWSER_LABELS[browser];
  const suffix = detail ? ` Chi tiết: ${detail}` : '';
  return launcherError(
    'BROWSER_NOT_FOUND',
    `Không tìm thấy ${label}. Cài đúng bản stable chính thức rồi chạy lại; spike không dùng Chromium, Chrome for Testing, Beta, Dev hoặc Canary thay kết quả.${suffix}`,
  );
}

async function findLinuxBrowser(browser, deps) {
  const candidates = await linuxExecutableCandidates(browser, deps);
  if (candidates.length === 0) {
    throw browserNotFoundError(browser);
  }
  const rejected = [];
  for (const executable of candidates) {
    try {
      const result = await deps.runCommand(executable, ['--version'], { timeoutMs: 5000 });
      const version = stableVersionFromOutput(browser, result.stdout);
      if (version) {
        return { executable, version, source: 'linux' };
      }
      rejected.push(`${executable}: ${result.stdout.trim().split(/\r?\n/, 1)[0] || 'không có version'}`);
    } catch (error) {
      rejected.push(`${executable}: ${error.message}`);
    }
  }
  throw browserNotFoundError(browser, rejected.join('; '));
}

function psQuote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function powerShellArgs(script) {
  const utf8Script = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`;
  return [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    Buffer.from(utf8Script, 'utf16le').toString('base64'),
  ];
}

async function runPowerShell(deps, script, timeoutMs = 10000) {
  const result = await deps.runCommand('powershell.exe', powerShellArgs(script), { timeoutMs });
  return result.stdout.trim();
}

function parseJsonOutput(output) {
  const trimmed = String(output || '').trim();
  if (!trimmed) {
    return [];
  }
  const arrayStart = trimmed.indexOf('[');
  const objectStart = trimmed.indexOf('{');
  const start = arrayStart >= 0 && objectStart >= 0
    ? Math.min(arrayStart, objectStart)
    : Math.max(arrayStart, objectStart);
  if (start < 0) {
    throw new Error('PowerShell không trả JSON');
  }
  const parsed = JSON.parse(trimmed.slice(start));
  return Array.isArray(parsed) ? parsed : [parsed];
}

function windowsDiscoveryScript(browser) {
  const spec = WINDOWS_CANDIDATES[browser];
  const keys = spec.registryKeys.map(psQuote).join(', ');
  const paths = spec.paths.map(psQuote).join(', ');
  return `$ErrorActionPreference = 'SilentlyContinue'
$paths = New-Object System.Collections.Generic.List[string]
foreach ($key in @(${keys})) {
  $item = Get-ItemProperty -Path $key
  if ($item) {
    $default = $item.'(default)'
    if ($default) { $paths.Add([string]$default) }
  }
}
foreach ($path in @(${paths})) { $paths.Add($path) }
$seen = @{}
$result = @()
foreach ($candidate in $paths) {
  if ([string]::IsNullOrWhiteSpace($candidate)) { continue }
  $key = $candidate.ToLowerInvariant()
  if ($seen.ContainsKey($key)) { continue }
  $seen[$key] = $true
  if (Test-Path -LiteralPath $candidate -PathType Leaf) {
    $info = (Get-Item -LiteralPath $candidate).VersionInfo
    $result += [pscustomobject]@{
      path = $candidate
      productName = [string]$info.ProductName
      version = [string]$info.ProductVersion
    }
  }
}
if ($result.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $result -Compress }`;
}

function validWindowsCandidate(browser, candidate) {
  const spec = WINDOWS_CANDIDATES[browser];
  if (!candidate || typeof candidate.path !== 'string') {
    return null;
  }
  const candidatePath = candidate.path.trim();
  const normalized = candidatePath.replace(/\//g, '\\').toLowerCase();
  if (!normalized.endsWith(`\\${spec.exeName}`)) {
    return null;
  }
  if (/\b(beta|dev|canary|chromium|testing|sxs)\b/i.test(candidatePath)) {
    return null;
  }
  const productName = String(candidate.productName || '').trim().toLowerCase();
  if (productName !== spec.productName) {
    return null;
  }
  const version = String(candidate.version || '').trim();
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)) {
    return null;
  }
  return { path: candidatePath, version, productName: candidate.productName, source: 'windows' };
}

async function findWslBrowser(browser, deps) {
  let output;
  try {
    output = await runPowerShell(deps, windowsDiscoveryScript(browser), 10000);
  } catch (error) {
    throw launcherError(
      'POWERSHELL_FAILED',
      `Không gọi được powershell.exe để tìm ${BROWSER_LABELS[browser]} trên Windows từ WSL: ${error.message}. Bật WSL interop và kiểm tra powershell.exe trong PATH.`,
    );
  }
  let candidates;
  try {
    candidates = parseJsonOutput(output);
  } catch (error) {
    throw browserNotFoundError(browser, `không đọc được kết quả PowerShell (${error.message})`);
  }
  for (const candidate of candidates) {
    const valid = validWindowsCandidate(browser, candidate);
    if (valid) {
      return valid;
    }
  }
  throw browserNotFoundError(browser, candidates.length ? 'PowerShell chỉ thấy ứng viên không phải stable' : 'registry và thư mục cài đặt không có browser');
}

function joinWindowsPath(root, ...parts) {
  const cleanRoot = String(root).replace(/[\\/]+$/, '');
  const cleanParts = parts.map((part) => String(part).replace(/^[\\/]+|[\\/]+$/g, ''));
  return [cleanRoot, ...cleanParts].join('\\');
}

async function windowsLocalAppData(deps) {
  let output;
  try {
    output = await runPowerShell(deps, '[Console]::Write([Environment]::GetFolderPath(\'LocalApplicationData\'))', 5000);
  } catch (error) {
    throw launcherError(
      'LOCALAPPDATA_FAILED',
      `Không đọc được LocalAppData của Windows qua powershell.exe: ${error.message}. Cần profile riêng trong LocalAppData để tránh dùng cookie hay phiên đăng nhập ngoài ý muốn.`,
    );
  }
  const value = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) || '';
  if (!/^[A-Za-z]:\\/.test(value)) {
    throw launcherError('LOCALAPPDATA_FAILED', `PowerShell trả LocalAppData không hợp lệ: ${JSON.stringify(value)}`);
  }
  return value;
}

async function ensureWindowsDirectory(deps, windowsPath) {
  const script = `$ErrorActionPreference = 'Stop'\nNew-Item -ItemType Directory -Force -LiteralPath ${psQuote(windowsPath)} | Out-Null`;
  try {
    await runPowerShell(deps, script, 5000);
  } catch (error) {
    throw launcherError('PROFILE_FAILED', `Không tạo được profile riêng ${windowsPath}: ${error.message}`);
  }
}

async function toWslPath(deps, windowsPath, description) {
  let result;
  try {
    result = await deps.runCommand('wslpath', ['-u', windowsPath], { timeoutMs: 5000 });
  } catch (error) {
    throw launcherError('WSLPATH_FAILED', `Không chuyển được đường dẫn ${description} sang WSL bằng wslpath: ${error.message}`);
  }
  const value = result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) || '';
  if (!value.startsWith('/')) {
    throw launcherError('WSLPATH_FAILED', `wslpath trả đường dẫn ${description} không hợp lệ: ${JSON.stringify(value)}`);
  }
  return value;
}

function linuxProfileDir(deps, browser, auth) {
  const xdgDataHome = String(deps.env.XDG_DATA_HOME || '').trim();
  const base = xdgDataHome || path.join(deps.homeDir, '.local', 'share');
  return path.join(base, 'dubflow-caption-gate', 'profiles', browser, auth);
}

async function prepareProfile(environment, target, deps) {
  if (environment.isWsl) {
    const localAppData = await windowsLocalAppData(deps);
    const windowsPath = joinWindowsPath(localAppData, 'DubflowCaptionGate', 'profiles', target.browser, target.auth);
    await ensureWindowsDirectory(deps, windowsPath);
    const fsPath = await toWslPath(deps, windowsPath, 'profile');
    return { launchPath: windowsPath, fsPath };
  }
  const fsPath = linuxProfileDir(deps, target.browser, target.auth);
  try {
    await deps.mkdir(fsPath, { recursive: true });
  } catch (error) {
    throw launcherError('PROFILE_FAILED', `Không tạo được profile riêng ${fsPath}: ${error.message}`);
  }
  return { launchPath: fsPath, fsPath };
}

async function readDevToolsIdentity(profileFsPath, deps) {
  const raw = await deps.readFile(path.join(profileFsPath, 'DevToolsActivePort'), 'utf8');
  const lines = String(raw).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const port = Number(lines[0]);
  const browserPath = lines[1];
  if (!Number.isInteger(port) || port <= 0 || port > 65535 || typeof browserPath !== 'string' || !browserPath.startsWith('/devtools/browser/')) {
    return null;
  }
  return { port, browserPath };
}

function cdpWebSocketPath(payload, port) {
  if (!payload || typeof payload.webSocketDebuggerUrl !== 'string') {
    return null;
  }
  let url;
  try {
    url = new URL(payload.webSocketDebuggerUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'ws:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    return null;
  }
  const wsPort = url.port ? Number(url.port) : 80;
  if (wsPort !== port || !url.pathname.startsWith('/devtools/browser/')) {
    return null;
  }
  return url.pathname;
}

async function verifyProfileCdp(profileFsPath, deps) {
  let identity;
  try {
    identity = await readDevToolsIdentity(profileFsPath, deps);
  } catch {
    return null;
  }
  if (!identity) {
    return null;
  }
  const endpoint = `http://127.0.0.1:${identity.port}`;
  let payload;
  try {
    payload = await deps.fetchJson(`${endpoint}/json/version`, 700);
  } catch {
    return null;
  }
  if (cdpWebSocketPath(payload, identity.port) !== identity.browserPath) {
    return null;
  }
  return { endpoint, identity, payload };
}

async function waitForVerifiedProfileCdp(profileFsPath, deps, timeoutMs) {
  const deadline = deps.now() + timeoutMs;
  while (deps.now() <= deadline) {
    const verified = await verifyProfileCdp(profileFsPath, deps);
    if (verified) {
      return verified;
    }
    await deps.sleep(100);
  }
  return null;
}

function browserArgs(profileLaunchPath) {
  return [
    `--user-data-dir=${profileLaunchPath}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    'about:blank',
  ];
}

async function spawnAndConfirm(deps, executable, args) {
  let child;
  try {
    child = deps.spawnProcess(executable, args, { detached: true, stdio: 'ignore' });
  } catch (error) {
    throw launcherError('BROWSER_SPAWN_FAILED', `Không gọi được browser ${executable}: ${error.message}`);
  }
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    const timer = setTimeout(() => finish(new Error('không nhận được xác nhận spawn sau 3 giây')), 3000);
    child.once('spawn', () => finish(null));
    child.once('error', (error) => finish(error));
  }).catch((error) => {
    throw launcherError('BROWSER_SPAWN_FAILED', `Không khởi động được browser ${executable}: ${error.message}`);
  });
  if (typeof child.unref === 'function') {
    child.unref();
  }
  return child;
}

export async function launch(browser, auth, overrides = {}) {
  const target = targetSpec(browser, auth);
  const deps = { ...defaultDependencies(), ...overrides };
  const environment = deps.environment || await detectEnvironment(deps);
  if (!environment.isWsl) {
    requireLinuxDisplay(deps.env);
  }

  const install = environment.isWsl
    ? await findWslBrowser(target.browser, deps)
    : await findLinuxBrowser(target.browser, deps);
  const profile = await prepareProfile(environment, target, deps);

  const alreadyOpen = await verifyProfileCdp(profile.fsPath, deps);
  if (alreadyOpen) {
    return alreadyOpen.endpoint;
  }

  const executable = environment.isWsl
    ? await toWslPath(deps, install.path, 'browser')
    : install.executable;
  await spawnAndConfirm(deps, executable, browserArgs(profile.launchPath));

  const ready = await waitForVerifiedProfileCdp(profile.fsPath, deps, 15000);
  if (!ready) {
    throw launcherError(
      'CDP_TIMEOUT',
      `${target.label} đã được gọi nhưng CDP loopback chưa xác minh đúng profile/port sau 15 giây. Nếu profile ${target.browser}/${target.auth} đang mở trong một cửa sổ khác, đóng cửa sổ đó rồi chạy lại. Không trả endpoint vì không thể loại trừ nhầm profile hoặc nhầm port.`,
    );
  }
  return ready.endpoint;
}
