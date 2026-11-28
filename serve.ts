// serve.ts — a small static server for game/, built on the Node 22 standard library.
//
//   node serve.ts             # http://localhost:8080
//   node serve.ts --port 9000
//
// Requests are pinned under game/; a directory request falls back to its index.html. Development
// only: it sets no caching headers and is not hardened for the open internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_DIR = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const DEFAULT_PORT = 8080;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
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

/** Read `--port N` from the command line, falling back when it is missing or unusable. */
function chosenPort(args: string[]): number {
  const at = args.indexOf('--port');
  const asked = at === -1 ? DEFAULT_PORT : Number(args[at + 1]);
  const valid = Number.isInteger(asked) && asked > 0 && asked < 65536;
  return valid ? asked : DEFAULT_PORT;
}

/**
 * Map a URL path to a file under GAME_DIR. Returns null for anything that would climb out of the
 * directory, so a crafted `/../` request can never read the rest of the disk.
 */
function fileUnder(pathname: string): string | null {
  const target = resolve(join(GAME_DIR, normalize(pathname)));
  if (target === GAME_DIR) return target;
  return target.startsWith(GAME_DIR + sep) ? target : null;
}

const port = chosenPort(process.argv.slice(2));

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end('bad request');
    return;
  }

  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = fileUnder(pathname);
  if (!file) {
    response.writeHead(403).end('forbidden');
    return;
  }

  let size: number;
  try {
    const info = statSync(file);
    if (!info.isFile()) throw new Error('not a file');
    size = info.size;
  } catch {
    response.writeHead(404).end('not found');
    return;
  }

  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`serving game/ on http://localhost:${port}`);
});
