// main.ts — package this repository's entry for the grader.
//
// The entry is the game/ folder: static files, no build step, no network. This script copies
// game/ and screenshots/ beside itself into the output directory and writes dossier.json there —
// the summary the judge reads — with the vendored make.fun library. The caps below are the
// scorer's own limits, so an entry the scorer would reject never gets packaged.
//
// Locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The scorer's reference caps (reference/gate.json), enforced before packaging. */
const LIMITS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy every regular file from one directory into another, keeping the file names. */
function copyFlat(from: string, to: string): void {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    if (statSync(source).isFile()) copyFileSync(source, join(to, name));
  }
}

/** Copy a directory and everything under it, recreating the tree at the destination. */
function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    const target = join(to, name);
    if (statSync(source).isDirectory()) copyTree(source, target);
    else copyFileSync(source, target);
  }
}

mkdirSync(output, { recursive: true });

// The game travels whole, subdirectories and all.
copyTree(join(root, 'game'), join(output, 'game'));

// Screenshots are flat files; the repository may have none yet.
copyFlat(join(root, 'screenshots'), join(output, 'screenshots'));

writeFileSync(join(output, 'dossier.json'), buildDossier(output, LIMITS));
console.log(`packaged game/ and screenshots/ into ${output}, with dossier.json beside them`);
