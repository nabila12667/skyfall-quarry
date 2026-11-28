# Skyfall Quarry

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/nabila12667/skyfall-quarry/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/nabila12667/skyfall-quarry/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Skyfall Quarry is a WebGL voxel sandbox with a gravity-flip twist, built for
make.fun's ["Make Minecraft (with a twist!)" bounty](https://make.fun/bounty/make-minecraft-01)
($1,000 in USDC).

The game is the `game/` folder: plain static files a desktop browser loads
offline, with no library and no network request. `game/index.html` starts a
hand-written WebGL voxel renderer over a procedurally grown pair of islands.
The twist is gravity: press **G** (or the FLIP button) and gravity reverses —
the camera rolls a half turn, you walk the other floor, and loose driftdust
pours the way gravity pulls. Collect ten skyglass shards, mind the hull that
drains in the void, and restart when you fall.

## Play it

```sh
node serve.ts
```

Then open http://localhost:8080. Node 22, standard library only, no build step.

## Build the dossier

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and
writes `dossier.json` there, the summary the judge reads, using the vendored
make.fun library (`vendor/makefun-game.ts`, unchanged from the kit).

## Licence

MIT.
