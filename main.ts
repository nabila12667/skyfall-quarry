// Skyfall Quarry, a make-minecraft-01 entry (Node 22, standard library only).
//
// The game is this repository's game/ folder: plain static files a desktop browser loads offline,
// with no library and no network request. game/index.html starts a hand-written WebGL voxel
// renderer (game/src/renderer.js, game/src/mesher.js) over a procedurally grown pair of islands
// (game/src/worldgen.js). The twist is gravity: game/src/game.js flips it, game/src/player.js walks
// either floor, game/src/camera.js rolls the view a half turn, and loose driftdust pours the way
// gravity pulls. Ten skyglass shards, a hull that drains in the void, and a restart close the loop.
//
// This program hands the entry in: it copies game/ and screenshots/ from beside this file into the
// output directory and writes dossier.json there, the summary the judge reads, using the vendored
// make.fun library (vendor/makefun-game.ts, unchanged from the kit). The caps below are the
// scorer's own.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json). Only text_max_bytes shapes the bytes; the rest
// refuse an entry the scorer would refuse: more than 4 screenshots or one over 256 KiB, more than
// 993 files in game/ or 48 MiB of game files in all, or a path under game/ over 1000 bytes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputDir, { recursive: true });

// game/ is the entry itself; screenshots/ travels beside it when the repository has any.
cpSync(join(repoDir, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
const shotsDir = join(repoDir, 'screenshots');
if (existsSync(shotsDir)) cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });

writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, CAPS));
