import { execFile as execFileCb, spawn } from 'node:child_process';
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { filterTutorialScriptByActs } from '../src/tutorial/cinema.js';
import { createTutorialScript } from '../src/tutorial/script.js';

const execFile = promisify(execFileCb);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const AUDIO_EXTENSIONS = ['.wav', '.mp3', '.m4a', '.ogg', '.flac', '.opus'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Parse CLI options for `scripts/record-showcase.js`.
 */
export function parseCliArgs(argv = []) {
  const options = {
    acts: null,
    outDir: path.resolve(ROOT_DIR, 'showcase-output'),
    fps: 60,
    width: 1920,
    height: 1080,
    audioDir: null,
    musicPath: null,
    musicVolume: 0.14,
    minHoldMs: 1200,
    audioPadMs: 500,
    holdScale: 1,
    driver: 'auto',
    chromePath: null,
    timeoutMs: 600_000,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for CLI flag ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--acts') {
      options.acts = next();
    } else if (arg === '--out') {
      options.outDir = path.resolve(next());
    } else if (arg === '--fps') {
      options.fps = Math.max(1, Math.round(Number(next()) || 60));
    } else if (arg === '--width') {
      options.width = Math.max(320, Math.round(Number(next()) || 1920));
    } else if (arg === '--height') {
      options.height = Math.max(240, Math.round(Number(next()) || 1080));
    } else if (arg === '--audio-dir') {
      options.audioDir = path.resolve(next());
    } else if (arg === '--music') {
      options.musicPath = path.resolve(next());
    } else if (arg === '--music-volume') {
      const vol = Number(next());
      options.musicVolume = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 0.14;
    } else if (arg === '--min-hold-ms') {
      const ms = Number(next());
      options.minHoldMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 1200;
    } else if (arg === '--audio-pad-ms') {
      const ms = Number(next());
      options.audioPadMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 500;
    } else if (arg === '--hold-scale') {
      const scale = Number(next());
      options.holdScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    } else if (arg === '--driver') {
      const driver = String(next()).trim().toLowerCase();
      if (!['auto', 'playwright', 'cdp'].includes(driver)) {
        throw new Error(`Unsupported --driver "${driver}". Use auto, playwright, or cdp.`);
      }
      options.driver = driver;
    } else if (arg === '--chrome') {
      options.chromePath = next();
    } else if (arg === '--timeout-ms') {
      const ms = Number(next());
      options.timeoutMs = Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 600_000;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return options;
}

/**
 * Compute Cinema step hold duration (`ms`) from an audio clip duration (`seconds`).
 * Uses `max(D + audioPadMs, minHoldMs)` so narration and visuals stay locked in sync.
 */
export function computeAudioStepHoldMs(
  durationSeconds,
  { audioPadMs = 500, minHoldMs = 1200 } = {},
) {
  const safeDurationMs = Math.max(0, Math.ceil((Number(durationSeconds) || 0) * 1000));
  return Math.max(safeDurationMs + Math.max(0, audioPadMs), Math.max(0, minHoldMs));
}

/**
 * Escape a file path for `ffmpeg` ffconcat manifests.
 */
function escapeConcatPath(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/'/g, "'\\''");
}

/**
 * Build an `ffmpeg` `ffconcat version 1.0` manifest from timestamped frame files.
 */
export function buildConcatManifest(frames, totalDurationMs) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('Cannot build concat manifest without captured frames.');
  }

  const minFrameSec = 1 / 120;
  const totalSec = Math.max(minFrameSec, (Number(totalDurationMs) || 0) / 1000);
  const lines = ['ffconcat version 1.0'];

  for (let i = 0; i < frames.length; i += 1) {
    const current = frames[i];
    const currentSec = Math.max(0, (Number(current.timestampMs) || 0) / 1000);
    const nextSec =
      i + 1 < frames.length
        ? Math.max(currentSec + minFrameSec, (Number(frames[i + 1].timestampMs) || 0) / 1000)
        : Math.max(currentSec + minFrameSec, totalSec);
    const durationSec = Math.max(minFrameSec, nextSec - currentSec);

    lines.push(`file '${escapeConcatPath(current.filePath)}'`);
    lines.push(`duration ${durationSec.toFixed(6)}`);
  }

  // Repeat the final frame without a duration so ffmpeg honors the last duration entry.
  const lastFrame = frames[frames.length - 1];
  lines.push(`file '${escapeConcatPath(lastFrame.filePath)}'`);
  return `${lines.join('\n')}\n`;
}

/**
 * Build deterministic `ffmpeg` CLI arguments for pre-mixing per-step voiceover clips
 * and optional looping background music into a single lossless stereo FLAC track.
 */
export function buildAudioPremixArgs({
  audioClips = [],
  musicPath = null,
  musicVolume = 0.14,
  totalDurationMs = 0,
  outputPath,
}) {
  const args = ['-y'];
  const validClips = Array.isArray(audioClips)
    ? audioClips.filter((clip) => clip && clip.filePath)
    : [];

  for (const clip of validClips) {
    args.push('-i', clip.filePath);
  }

  const hasMusic = Boolean(musicPath);
  if (hasMusic) {
    args.push('-stream_loop', '-1', '-i', musicPath);
  }

  const trimSec = Math.max(1, (Number(totalDurationMs) || 1000) / 1000 + 1).toFixed(3);
  const filterParts = [];
  const mixInputs = [];

  for (let i = 0; i < validClips.length; i += 1) {
    const delayMs = Math.max(0, Math.round(Number(validClips[i].startMs) || 0));
    const label = `vc${i}`;
    filterParts.push(
      `[${i}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=${delayMs}|${delayMs}[${label}]`,
    );
    mixInputs.push(`[${label}]`);
  }

  if (hasMusic) {
    const musicInputIdx = validClips.length;
    const vol = Number.isFinite(musicVolume) ? Math.min(1, Math.max(0, musicVolume)) : 0.14;
    filterParts.push(
      `[${musicInputIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${trimSec},volume=${vol}[bgm]`,
    );
    mixInputs.push('[bgm]');
  }

  if (mixInputs.length === 1) {
    filterParts.push(`${mixInputs[0]}apad,atrim=0:${trimSec}[aout]`);
  } else {
    filterParts.push(
      `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:dropout_transition=0:normalize=0,apad,atrim=0:${trimSec}[aout]`,
    );
  }

  args.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[aout]',
    '-c:a',
    'flac',
    '-ar',
    '48000',
    '-ac',
    '2',
    outputPath,
  );

  return args;
}

/**
 * Build deterministic `ffmpeg` CLI arguments for encoding 1080p60 H.264 video
 * and muxing optional per-step voiceover clips + background music (or a pre-mixed track).
 */
export function buildAudioMuxArgs({
  videoInputPath,
  isConcatManifest = false,
  preMixedAudioPath = null,
  audioClips = [],
  musicPath = null,
  musicVolume = 0.14,
  totalDurationMs = 0,
  outputPath,
  fps = 60,
  width = 1920,
  height = 1080,
}) {
  const args = ['-y'];

  if (isConcatManifest) {
    args.push('-f', 'concat', '-safe', '0');
  }
  args.push('-i', videoInputPath);

  const videoFilter = `fps=${fps},scale=${width}:${height}:flags=lanczos,format=yuv420p`;

  if (preMixedAudioPath) {
    args.push(
      '-i',
      preMixedAudioPath,
      '-vf',
      videoFilter,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(fps),
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-max_muxing_queue_size',
      '1024',
      '-shortest',
      '-movflags',
      '+faststart',
      outputPath,
    );
    return args;
  }

  const validClips = Array.isArray(audioClips)
    ? audioClips.filter((clip) => clip && clip.filePath)
    : [];

  for (const clip of validClips) {
    args.push('-i', clip.filePath);
  }

  const hasMusic = Boolean(musicPath);
  if (hasMusic) {
    args.push('-stream_loop', '-1', '-i', musicPath);
  }

  if (validClips.length === 0 && !hasMusic) {
    args.push(
      '-vf',
      videoFilter,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(fps),
      '-movflags',
      '+faststart',
      '-an',
      outputPath,
    );
    return args;
  }

  const filterParts = [`[0:v]${videoFilter}[vout]`];
  const mixInputs = [];

  for (let i = 0; i < validClips.length; i += 1) {
    const inputIdx = 1 + i;
    const delayMs = Math.max(0, Math.round(Number(validClips[i].startMs) || 0));
    const label = `vc${i}`;
    filterParts.push(
      `[${inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,adelay=${delayMs}|${delayMs}[${label}]`,
    );
    mixInputs.push(`[${label}]`);
  }

  if (hasMusic) {
    const musicInputIdx = 1 + validClips.length;
    const durationSec = Math.max(1, (Number(totalDurationMs) || 1000) / 1000).toFixed(3);
    const vol = Number.isFinite(musicVolume) ? Math.min(1, Math.max(0, musicVolume)) : 0.14;
    filterParts.push(
      `[${musicInputIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${durationSec},volume=${vol}[bgm]`,
    );
    mixInputs.push('[bgm]');
  }

  if (mixInputs.length === 1) {
    const singleLabel = mixInputs[0];
    filterParts.push(`${singleLabel}apad[aout]`);
  } else {
    filterParts.push(
      `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:dropout_transition=0:normalize=0,apad[aout]`,
    );
  }

  args.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-max_muxing_queue_size',
    '1024',
    '-shortest',
    '-movflags',
    '+faststart',
    outputPath,
  );

  return args;
}

async function fileExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function probeAudioDurationSeconds(filePath) {
  const { stdout } = await execFile('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const parsed = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Could not probe audio duration via ffprobe for ${filePath}`);
  }
  return parsed;
}

async function resolveAudioStepClips(audioDir, steps, { audioPadMs, minHoldMs }) {
  if (!audioDir) {
    return { stepMinHoldMs: {}, clipByStepId: new Map() };
  }

  const entries = await readdir(audioDir, { withFileTypes: true });
  const filesByStem = new Map();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!AUDIO_EXTENSIONS.includes(ext)) continue;
    const stem = path.basename(entry.name, ext);
    if (!filesByStem.has(stem)) {
      filesByStem.set(stem, path.join(audioDir, entry.name));
    }
  }

  let manifestMap = null;
  const manifestPath = path.join(audioDir, 'manifest.json');
  if (await fileExists(manifestPath)) {
    const raw = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifestMap = raw?.steps && typeof raw.steps === 'object' ? raw.steps : raw;
  }

  const stepMinHoldMs = {};
  const clipByStepId = new Map();

  for (const step of steps) {
    if (!step?.id || step.kind === 'chapter') continue;
    let clipPath = null;
    if (manifestMap && typeof manifestMap[step.id] === 'string') {
      const candidate = path.resolve(audioDir, manifestMap[step.id]);
      if (await fileExists(candidate)) {
        clipPath = candidate;
      }
    }
    if (!clipPath) {
      clipPath = filesByStem.get(step.id) ?? null;
    }
    if (!clipPath) continue;

    const durationSeconds = await probeAudioDurationSeconds(clipPath);
    const holdMs = computeAudioStepHoldMs(durationSeconds, { audioPadMs, minHoldMs });
    stepMinHoldMs[step.id] = holdMs;
    clipByStepId.set(step.id, { filePath: clipPath, durationSeconds, holdMs });
  }

  return { stepMinHoldMs, clipByStepId };
}

async function startStaticServer() {
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const normalized = path.posix.normalize(decodeURIComponent(url.pathname));
      const rel = normalized === '/' ? 'index.html' : normalized.replace(/^\/+/, '');
      const candidate = path.resolve(ROOT_DIR, rel);
      const relativeCheck = path.relative(ROOT_DIR, candidate);
      if (relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const info = await stat(candidate);
      const target = info.isDirectory() ? path.join(candidate, 'index.html') : candidate;
      const body = await readFile(target);
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': body.byteLength,
        'Cache-Control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 8080;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

async function findChromeExecutable(explicitPath) {
  if (explicitPath) {
    return explicitPath;
  }
  const envPath = process.env.CHROME_BIN;
  if (envPath && (await fileExists(envPath))) {
    return envPath;
  }
  const candidates = [
    'google-chrome',
    'chromium',
    'chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const candidate of candidates) {
    if (candidate.startsWith('/')) {
      if (await fileExists(candidate)) return candidate;
    } else {
      try {
        const { stdout } = await execFile('which', [candidate]);
        const resolved = stdout.trim().split('\n')[0];
        if (resolved) return resolved;
      } catch {
        // Try next candidate
      }
    }
  }
  throw new Error('Could not find Chrome/Chromium binary. Pass --chrome /path/to/chrome.');
}

async function createCdpSession(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', (err) => reject(err?.error ?? new Error('CDP WebSocket error')), {
      once: true,
    });
  });

  let nextId = 1;
  const pending = new Map();
  const eventListeners = new Map();

  ws.addEventListener('message', (msg) => {
    let payload;
    try {
      payload = JSON.parse(String(msg.data));
    } catch {
      return;
    }
    if (typeof payload.id === 'number') {
      const entry = pending.get(payload.id);
      if (entry) {
        pending.delete(payload.id);
        if (payload.error) {
          entry.reject(new Error(`CDP ${entry.method}: ${payload.error.message}`));
        } else {
          entry.resolve(payload.result ?? {});
        }
      }
      return;
    }
    if (payload.method) {
      for (const fn of eventListeners.get(payload.method) ?? []) {
        fn(payload.params ?? {});
      }
    }
  });

  function send(method, params = {}) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, method });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  function on(method, fn) {
    let list = eventListeners.get(method);
    if (!list) {
      list = [];
      eventListeners.set(method, list);
    }
    list.push(fn);
    return () => {
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  async function evaluate(expression, { awaitPromise = false } = {}) {
    const result = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text ??
          'Runtime.evaluate failed',
      );
    }
    return result.result?.value;
  }

  function close() {
    for (const entry of pending.values()) {
      entry.reject(new Error('CDP connection closed'));
    }
    pending.clear();
    ws.close();
  }

  return { send, on, evaluate, close };
}

async function captureWithCdp({
  url,
  width,
  height,
  stepMinHoldMs,
  chromePath,
  timeoutMs,
  tmpDir,
}) {
  const executable = await findChromeExecutable(chromePath);
  const profileDir = path.join(tmpDir, 'chrome-profile');
  const framesDir = path.join(tmpDir, 'frames');
  await mkdir(profileDir, { recursive: true });
  await mkdir(framesDir, { recursive: true });

  const chrome = spawn(
    executable,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--window-size=${width},${height}`,
      `--user-data-dir=${profileDir}`,
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  let cdp = null;
  try {
    const wsEndpoint = await new Promise((resolve, reject) => {
      let stderrBuf = '';
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for Chrome DevTools endpoint. stderr:\n${stderrBuf}`));
      }, 15_000);

      chrome.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8');
        const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });

      chrome.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited early (${code}). stderr:\n${stderrBuf}`));
      });
    });

    const devToolsBase = wsEndpoint.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');
    let targetWsUrl = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const res = await fetch(`${devToolsBase}/json/list`);
      const targets = await res.json();
      const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget) {
        targetWsUrl = pageTarget.webSocketDebuggerUrl;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!targetWsUrl) {
      throw new Error('Could not acquire Chrome page DevTools WebSocket target.');
    }

    cdp = await createCdpSession(targetWsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url });

    const deadline = Date.now() + 20_000;
    let ready = false;
    while (Date.now() < deadline) {
      ready = Boolean(await cdp.evaluate('Boolean(window.__CHRONOCIV_CINEMA__)'));
      if (ready) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!ready) {
      throw new Error('Cinema Mode bridge window.__CHRONOCIV_CINEMA__ did not initialize.');
    }

    if (stepMinHoldMs && Object.keys(stepMinHoldMs).length > 0) {
      await cdp.evaluate(
        `window.__CHRONOCIV_CINEMA__.setStepMinHoldMs(${JSON.stringify(stepMinHoldMs)})`,
      );
    }

    const frames = [];
    let frameIndex = 0;
    let writeQueue = Promise.resolve();
    const startPerfMs = performance.now();

    const offScreencast = cdp.on('Page.screencastFrame', (params) => {
      const relMs = Math.max(0, performance.now() - startPerfMs);
      const currentIdx = frameIndex;
      frameIndex += 1;
      const framePath = path.join(framesDir, `frame-${String(currentIdx).padStart(6, '0')}.jpg`);
      frames.push({ filePath: framePath, timestampMs: relMs });
      cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
      writeQueue = writeQueue.then(() =>
        writeFile(framePath, Buffer.from(params.data, 'base64')),
      );
    });

    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 92,
      maxWidth: width,
      maxHeight: height,
      everyNthFrame: 1,
    });

    // Capture initial t=0 frame and launch Cinema playback
    const initialShot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const initialIdx = frameIndex;
    frameIndex += 1;
    const initialFramePath = path.join(
      framesDir,
      `frame-${String(initialIdx).padStart(6, '0')}.jpg`,
    );
    frames.push({ filePath: initialFramePath, timestampMs: 0 });
    writeQueue = writeQueue.then(() =>
      writeFile(initialFramePath, Buffer.from(initialShot.data, 'base64')),
    );

    await cdp.evaluate('window.__CHRONOCIV_CINEMA__.start()');

    const completionPromise = cdp.evaluate('window.__CHRONOCIV_CINEMA__.waitForComplete()', {
      awaitPromise: true,
    });
    let captureTimeoutId = null;
    const timeoutPromise = new Promise((_, reject) => {
      captureTimeoutId = setTimeout(
        () => reject(new Error(`Cinema capture timed out after ${timeoutMs}ms`)),
        timeoutMs,
      );
    });
    let result;
    try {
      result = await Promise.race([completionPromise, timeoutPromise]);
    } finally {
      if (captureTimeoutId !== null) {
        clearTimeout(captureTimeoutId);
      }
    }

    const finalRelMs = Math.max(
      result?.recording?.durationMs ?? 0,
      performance.now() - startPerfMs,
    );
    const finalShot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const finalIdx = frameIndex;
    frameIndex += 1;
    const finalFramePath = path.join(framesDir, `frame-${String(finalIdx).padStart(6, '0')}.jpg`);
    frames.push({ filePath: finalFramePath, timestampMs: finalRelMs });
    writeQueue = writeQueue.then(() =>
      writeFile(finalFramePath, Buffer.from(finalShot.data, 'base64')),
    );

    await cdp.send('Page.stopScreencast').catch(() => {});
    offScreencast();
    await writeQueue;

    frames.sort((a, b) => a.timestampMs - b.timestampMs);
    const manifestPath = path.join(tmpDir, 'frames.ffconcat');
    await writeFile(manifestPath, buildConcatManifest(frames, finalRelMs), 'utf8');

    return {
      videoInputPath: manifestPath,
      isConcatManifest: true,
      totalDurationMs: finalRelMs,
      recording: result.recording,
      chaptersText: result.chaptersText,
      srtText: result.srtText,
    };
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    await new Promise((resolve) => {
      const forceTimer = setTimeout(() => {
        chrome.kill('SIGKILL');
        resolve();
      }, 2500);
      chrome.once('exit', () => {
        clearTimeout(forceTimer);
        resolve();
      });
    });
  }
}

async function captureWithPlaywright({
  playwrightMod,
  url,
  width,
  height,
  stepMinHoldMs,
  timeoutMs,
  tmpDir,
}) {
  const videoDir = path.join(tmpDir, 'pw-video');
  await mkdir(videoDir, { recursive: true });

  const browser = await playwrightMod.chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width, height },
      recordVideo: { dir: videoDir, size: { width, height } },
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__CHRONOCIV_CINEMA__));
    if (stepMinHoldMs && Object.keys(stepMinHoldMs).length > 0) {
      await page.evaluate(
        (holds) => window.__CHRONOCIV_CINEMA__.setStepMinHoldMs(holds),
        stepMinHoldMs,
      );
    }

    const startPerfMs = performance.now();
    await page.evaluate(() => window.__CHRONOCIV_CINEMA__.start());
    const result = await page.evaluate(() => window.__CHRONOCIV_CINEMA__.waitForComplete(), {
      timeout: timeoutMs,
    });
    const totalDurationMs = Math.max(
      result?.recording?.durationMs ?? 0,
      performance.now() - startPerfMs,
    );

    const video = page.video();
    await context.close();
    const videoInputPath = await video.path();

    return {
      videoInputPath,
      isConcatManifest: false,
      totalDurationMs,
      recording: result.recording,
      chaptersText: result.chaptersText,
      srtText: result.srtText,
    };
  } finally {
    await browser.close();
  }
}

/**
 * Capture and mux a ChronoCiv Cinema Mode showcase video, YouTube chapters, and `.srt` captions.
 */
export async function recordShowcase(rawOptions = {}) {
  const options = { ...parseCliArgs([]), ...rawOptions };
  const steps = filterTutorialScriptByActs(createTutorialScript(), options.acts);
  const { stepMinHoldMs, clipByStepId } = await resolveAudioStepClips(options.audioDir, steps, {
    audioPadMs: options.audioPadMs,
    minHoldMs: options.minHoldMs,
  });

  await mkdir(options.outDir, { recursive: true });
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'chronociv-showcase-'));
  const server = await startStaticServer();

  try {
    const query = new URLSearchParams({
      tutorial: 'cinema',
      autostart: '0',
      holdScale: String(options.holdScale),
    });
    if (options.acts) {
      query.set('acts', options.acts);
    }
    const targetUrl = `${server.baseUrl}/?${query.toString()}`;

    let playwrightMod = null;
    if (options.driver === 'auto' || options.driver === 'playwright') {
      try {
        playwrightMod = await import('playwright');
      } catch {
        if (options.driver === 'playwright') {
          throw new Error(
            'Playwright driver requested, but the "playwright" package is not installed.',
          );
        }
      }
    }

    const captureResult =
      playwrightMod && options.driver !== 'cdp'
        ? await captureWithPlaywright({
            playwrightMod,
            url: targetUrl,
            width: options.width,
            height: options.height,
            stepMinHoldMs,
            timeoutMs: options.timeoutMs,
            tmpDir,
          })
        : await captureWithCdp({
            url: targetUrl,
            width: options.width,
            height: options.height,
            stepMinHoldMs,
            chromePath: options.chromePath,
            timeoutMs: options.timeoutMs,
            tmpDir,
          });

    const audioClips = [];
    for (const recordedStep of captureResult.recording?.steps ?? []) {
      const clip = clipByStepId.get(recordedStep.id);
      if (clip) {
        audioClips.push({
          stepId: recordedStep.id,
          filePath: clip.filePath,
          startMs: recordedStep.startMs,
          durationSeconds: clip.durationSeconds,
        });
      }
    }

    const chaptersPath = path.join(options.outDir, 'chapters.txt');
    const captionsPath = path.join(options.outDir, 'captions.srt');
    const timelinePath = path.join(options.outDir, 'timeline.json');

    await writeFile(chaptersPath, captureResult.chaptersText ?? '', 'utf8');
    await writeFile(captionsPath, captureResult.srtText ?? '', 'utf8');
    await writeFile(
      timelinePath,
      `${JSON.stringify(
        {
          totalDurationMs: captureResult.totalDurationMs,
          width: options.width,
          height: options.height,
          fps: options.fps,
          acts: options.acts,
          audioClipCount: audioClips.length,
          recording: captureResult.recording,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const outputVideoPath = path.join(options.outDir, 'showcase.mp4');
    let ffmpegArgs;
    if (audioClips.length > 0 || Boolean(options.musicPath)) {
      const mixedAudioPath = path.join(tmpDir, 'mixed-audio.flac');
      const premixArgs = buildAudioPremixArgs({
        audioClips,
        musicPath: options.musicPath,
        musicVolume: options.musicVolume,
        totalDurationMs: captureResult.totalDurationMs,
        outputPath: mixedAudioPath,
      });
      await execFile('ffmpeg', premixArgs, { maxBuffer: 20 * 1024 * 1024 });

      ffmpegArgs = buildAudioMuxArgs({
        videoInputPath: captureResult.videoInputPath,
        isConcatManifest: captureResult.isConcatManifest,
        preMixedAudioPath: mixedAudioPath,
        totalDurationMs: captureResult.totalDurationMs,
        outputPath: outputVideoPath,
        fps: options.fps,
        width: options.width,
        height: options.height,
      });
    } else {
      ffmpegArgs = buildAudioMuxArgs({
        videoInputPath: captureResult.videoInputPath,
        isConcatManifest: captureResult.isConcatManifest,
        totalDurationMs: captureResult.totalDurationMs,
        outputPath: outputVideoPath,
        fps: options.fps,
        width: options.width,
        height: options.height,
      });
    }

    await execFile('ffmpeg', ffmpegArgs, { maxBuffer: 20 * 1024 * 1024 });

    return {
      outputVideoPath,
      chaptersPath,
      captionsPath,
      timelinePath,
      recording: captureResult.recording,
      audioClipCount: audioClips.length,
    };
  } finally {
    await server.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
}

function printHelp() {
  console.log(`Usage: node scripts/record-showcase.js [options]

Options:
  --acts <spec>          Filter Acts (e.g. "1", "1-2", "act-1-first-steps")
  --out <dir>            Output directory (default: showcase-output)
  --fps <n>              Target frame rate (default: 60)
  --width <px>           Viewport/video width (default: 1920)
  --height <px>          Viewport/video height (default: 1080)
  --audio-dir <dir>      Directory of per-step narration clips (<stepId>.wav/mp3/...)
  --music <file>         Optional looping background music track
  --music-volume <0..1>  Background music volume multiplier (default: 0.14)
  --min-hold-ms <ms>     Minimum step hold when syncing audio (default: 1200)
  --audio-pad-ms <ms>    Padding added after each audio clip duration (default: 500)
  --hold-scale <mult>    Step hold multiplier without audio (default: 1)
  --driver <mode>        Capture driver: auto | playwright | cdp (default: auto)
  --chrome <path>        Explicit Chrome/Chromium binary for cdp driver
  --timeout-ms <ms>      Maximum capture timeout (default: 600000)
  -h, --help             Show this help message
`);
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  const cliOptions = parseCliArgs(process.argv.slice(2));
  if (cliOptions.help) {
    printHelp();
    process.exit(0);
  }
  recordShowcase(cliOptions)
    .then((result) => {
      console.log(`Showcase captured successfully:
  Video:    ${result.outputVideoPath}
  Chapters: ${result.chaptersPath}
  Captions: ${result.captionsPath}
  Timeline: ${result.timelinePath}`);
    })
    .catch((err) => {
      console.error(err?.stack || err?.message || String(err));
      process.exit(1);
    });
}
