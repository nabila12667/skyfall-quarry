# Skyfall Quarry

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/nabila12667/skyfall-quarry/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/nabila12667/skyfall-quarry/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Skyfall Quarry is a WebGL voxel sandbox with a gravity-flip twist, built for
make.fun's ["Make Minecraft (with a twist!)" bounty](https://make.fun/bounty/make-minecraft-01)
($1,000 in USDC).

The game lives in `game/`: plain static files a desktop browser loads offline, with no library and
no network request. `game/index.html` starts a hand-written WebGL voxel renderer over two
procedurally grown islands. The twist is gravity — press **G** (or click FLIP) and it reverses:
the camera rolls a half turn, you walk the other island's floor, and loose driftdust pours the way
gravity pulls. Collect ten skyglass shards, mind the hull that drains while you hang in the void,
and restart when you fall.

## Inside the game folder

| File | Role |
| --- | --- |
| `src/tuning.js` | Block palette, world size and every shared constant |
| `src/noise.js` | Seeded random stream and lattice value noise |
| `src/voxels.js` | The block volume, aiming ray, light estimate and drift rule |
| `src/islands.js` | Grows the quarry, the upturned island and the ten shards |
| `src/avatar.js` | The digger's box: walking, hopping and landing on either side |
| `src/view.js` | First-person camera, including the half-turn roll |
| `src/mesher.js` | Bakes one tile of blocks into a vertex buffer |
| `src/gfx.js` | Sky, voxel and outline passes over cached tile meshes |
| `src/input.js` | Keyboard, mouse and pointer lock |
| `src/hud.js` | HUD readouts and the title, pause and end cards |
| `src/audio.js` | Every sound, synthesised with Web Audio |
| `src/session.js` | The rules of a run |
| `src/diorama.js` | The four staged screenshot scenes |
| `src/main.js` | Boot, the frame loop and the wiring between modules |

## Play it

```sh
node serve.ts
```

Then open http://localhost:8080. Node 22, standard library only, no build step.

## Build the dossier

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and writes `dossier.json`
there, the summary the judge reads, using the vendored make.fun library
(`vendor/makefun-game.ts`, unchanged from the kit).

## Screenshots

`shots.json` lists the four staged scenes the screenshots are taken from:
`?shot=title`, `?shot=play`, `?shot=twist` and `?shot=void`, all at seed `20261128`. They are
re-rendered headlessly from the real game, not painted by hand.

## Licence

MIT.
