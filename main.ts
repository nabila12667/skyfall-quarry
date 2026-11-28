// main.ts — package this repository's entry for the grader.
//
// The entry is game/: static files, no build step, no network. This script copies game/ and
// screenshots/ into the output directory and writes dossier.json beside them — the summary the
// judge reads — using the vendored make.fun library. The caps below are the scorer's own limits,
// applied before packaging so an entry the scorer would reject never reaches the output.
//
// Locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repo = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The scorer's reference caps (reference/gate.json). */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy the regular files directly inside one directory, keeping their names. */
function copyFiles(from: string, to: string): void {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    const source = join(from, entry);
    if (statSync(source).isFile()) copyFileSync(source, join(to, entry));
  }
}

/** Copy a directory whole, recreating every subdirectory at the destination. */
function copyFolder(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    const source = join(from, entry);
    const target = join(to, entry);
    if (statSync(source).isDirectory()) copyFolder(source, target);
    else copyFileSync(source, target);
  }
}

mkdirSync(destination, { recursive: true });

// The game travels whole, subdirectories and all.
copyFolder(join(repo, 'game'), join(destination, 'game'));

// Screenshots are flat files; the repository may have none yet.
copyFiles(join(repo, 'screenshots'), join(destination, 'screenshots'));

writeFileSync(join(destination, 'dossier.json'), buildDossier(destination, CAPS));
console.log(`packaged game/ and screenshots/ into ${destination}, with dossier.json beside them`);
