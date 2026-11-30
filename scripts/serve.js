import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);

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

function isInsideRoot(targetPath) {
  const relative = path.relative(ROOT_DIR, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function sendError(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(message);
}

async function resolveFile(requestPath) {
  const normalized = path.posix.normalize(requestPath);
  const relativePath = normalized === '/' ? 'index.html' : normalized.replace(/^\/+/, '');
  const candidate = path.resolve(ROOT_DIR, relativePath);

  if (!isInsideRoot(candidate)) {
    return { status: 403 };
  }

  let info;
  try {
    info = await stat(candidate);
  } catch {
    return { status: 404 };
  }

  if (info.isDirectory()) {
    const indexCandidate = path.join(candidate, 'index.html');
    if (!isInsideRoot(indexCandidate)) {
      return { status: 403 };
    }
    try {
      const indexInfo = await stat(indexCandidate);
      if (indexInfo.isFile()) {
        return { status: 200, filePath: indexCandidate };
      }
    } catch {
      return { status: 404 };
    }
    return { status: 404 };
  }

  if (!info.isFile()) {
    return { status: 404 };
  }

  return { status: 200, filePath: candidate };
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, 'Method Not Allowed');
    return;
  }

  let pathname;
  try {
    const url = new URL(req.url || '/', `http://${HOST}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendError(res, 400, 'Bad Request');
    return;
  }

  const resolved = await resolveFile(pathname);
  if (resolved.status === 403) {
    sendError(res, 403, 'Forbidden');
    return;
  }
  if (resolved.status !== 200) {
    sendError(res, 404, 'Not Found');
    return;
  }

  try {
    const body = await readFile(resolved.filePath);
    const ext = path.extname(resolved.filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.byteLength,
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(body);
  } catch {
    sendError(res, 500, 'Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
  console.log(`ChronoCiv dev server running at http://${HOST}:${actualPort}/`);
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
