// serve.ts — a development-only static server for game/, Node 22 standard library only.
//
//   node serve.ts            # http://localhost:8080
//   node serve.ts --port 9000
//
// It knows the MIME types a browser game needs, refuses any path that would leave game/, and
// serves index.html for a directory request. It is not meant to face the internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const FALLBACK_PORT = 8080;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

/** `--port N` when N is a usable port, else the default. */
function portFrom(argv: string[]): number {
  const at = argv.indexOf('--port');
  const asked = at === -1 ? FALLBACK_PORT : Number(argv[at + 1]);
  const usable = Number.isInteger(asked) && asked > 0 && asked < 65536;
  return usable ? asked : FALLBACK_PORT;
}

/** A path that is safely under ROOT, or null when it would escape. */
function resolveInside(pathname: string): string | null {
  const candidate = resolve(join(ROOT, normalize(pathname)));
  if (candidate === ROOT) return candidate;
  return candidate.startsWith(ROOT + sep) ? candidate : null;
}

const port = portFrom(process.argv.slice(2));

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end('bad request');
    return;
  }

  // A request for a directory gets that directory's index.html.
  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = resolveInside(pathname);
  if (!file) {
    response.writeHead(403).end('forbidden');
    return;
  }

  let size: number;
  try {
    const info = statSync(file);
    if (!info.isFile()) throw new Error('not a regular file');
    size = info.size;
  } catch {
    response.writeHead(404).end('not found');
    return;
  }

  response.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`serving game/ on http://localhost:${port}`);
});
