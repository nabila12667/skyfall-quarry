// main.js — boot, the frame loop and the wiring between modules.
//
// The loop reads input, advances the run, paints the frame and refreshes the HUD. Title, play,
// pause, win and lost all share it. A ?shot=title|play|twist|void query stages a scene and sets
// window.__shotReady for the screenshot harness instead of starting the loop.
import { BEST_KEY } from './palette.js';
import { createSfx } from './sfx.js';
import { createPanel } from './panel.js';
import { createKeys } from './keys.js';
import { createRenderer } from './gl.js';
import { createRun, MODE } from './run.js';
import { stageShot } from './scenes.js';

const query = new URLSearchParams(window.location.search);
const shot = query.get('shot');
const seedArg = Number.parseInt(query.get('seed') ?? '', 10);
const titleSeed = Number.isInteger(seedArg) ? seedArg : (Math.random() * 0xffffffff) >>> 0;

const canvas = document.getElementById('view');
const run = createRun();
const panel = createPanel();
const sfx = createSfx();

let renderer = null;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  const lede = document.querySelector('#screen-title .lede');
  if (lede) {
    lede.textContent = `This game needs WebGL, and the browser refused to start it: ${error.message}`;
  }
}

let best = readBest();
let clock = 0;
let hurtBeat = 0;
let shownMode = null;
let lastFrame = performance.now();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage is off: the best score lasts only as long as this visit.
  }
}

/** Hold the title camera beside the panel, looking across both islands. */
function titlePose() {
  const body = run.player.body;
  const eye = [body.x - 27, body.y + 13, body.z + 26];
  const focus = [body.x + 2, body.y + 14, body.z - 2];
  const dx = focus[0] - eye[0];
  const dy = focus[1] - eye[1];
  const dz = focus[2] - eye[2];
  const length = Math.hypot(dx, dy, dz);
  run.lens.setPose(eye, Math.atan2(dx, dz) + 0.42, Math.asin(dy / length) - 0.06, 0);
}

function beginRun() {
  sfx.ensure();
  run.start((Math.random() * 0xffffffff) >>> 0);
  panel.setTotal(run.state.total);
  panel.showScreen(null);
  panel.setHudVisible(true);
  document.body.classList.add('playing');
  keys.requestLock();
}

function backToTitle() {
  run.reset(titleSeed);
  run.setMode(MODE.title);
  titlePose();
  syncMode();
}

function setPaused(paused) {
  if (paused && run.state.mode === MODE.play) {
    run.setMode(MODE.pause);
    keys.releaseLock();
  } else if (!paused && run.state.mode === MODE.pause) {
    run.setMode(MODE.play);
    keys.requestLock();
  }
}

const keys = createKeys(canvas, {
  onFlip() {
    if (run.state.mode === MODE.play) run.flip();
  },
  onRestart() {
    if (run.state.mode !== MODE.title) beginRun();
  },
  onSlot(index) {
    if (run.state.mode === MODE.play) run.choose(index);
  },
  onWheel(delta) {
    if (run.state.mode === MODE.play) run.scroll(delta);
  },
  onLockChange(locked) {
    if (!locked && run.state.mode === MODE.play) {
      run.setMode(MODE.pause);
      syncMode();
    }
  },
  onCanvasPress() {
    if (run.state.mode === MODE.play) keys.requestLock();
  },
});

/** Show the screen and HUD state that belongs to the run's current mode. */
function syncMode() {
  const mode = run.state.mode;
  if (mode === shownMode) return;
  shownMode = mode;

  if (mode === MODE.play) {
    panel.showScreen(null);
    panel.setHudVisible(true);
    document.body.classList.add('playing');
  } else if (mode === MODE.pause) {
    panel.showScreen('pause');
    panel.setHudVisible(true);
    document.body.classList.remove('playing');
  } else if (mode === MODE.title) {
    panel.showScreen('title');
    panel.setHudVisible(false);
    document.body.classList.remove('playing');
  } else {
    if (run.state.score > best) {
      best = run.state.score;
      writeBest(best);
    }
    panel.setHudVisible(false);
    panel.showEnd(mode === MODE.won ? 'won' : 'lost', run.state, best);
    document.body.classList.remove('playing');
    keys.releaseLock();
  }
}

/** Turn one run event into sound and a line of feedback. */
function react(event) {
  switch (event.type) {
    case 'mine':
      sfx.mine();
      break;
    case 'place':
      sfx.place();
      break;
    case 'crystal':
      sfx.crystal();
      panel.toast(event.text);
      break;
    case 'flip':
      sfx.flip();
      panel.toast(event.text);
      break;
    case 'void':
      panel.toast(event.text);
      break;
    case 'empty':
      panel.toast('No blocks of that kind left — mine some more');
      break;
    case 'win':
      sfx.win();
      break;
    case 'lose':
      sfx.lose();
      break;
    default:
      break;
  }
}

function frame(now) {
  requestAnimationFrame(frame);

  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  clock += dt;

  const mode = run.state.mode;
  if (mode === MODE.play) {
    const axes = keys.axis();
    run.update(dt, {
      look: keys.takeLook(),
      forward: axes.forward,
      strafe: axes.strafe,
      jump: keys.wantsJump,
      sprint: keys.sprinting,
      mine: keys.takeMine() || keys.mining,
      place: keys.takePlace(),
    });

    if (run.state.inVoid) {
      hurtBeat += dt;
      if (hurtBeat > 0.85) {
        hurtBeat = 0;
        sfx.hurt();
      }
    } else {
      hurtBeat = 0;
    }
  } else {
    // Drop look and clicks that arrived while a card was up.
    keys.takeLook();
    keys.takeMine();
    keys.takePlace();
  }

  for (const event of run.drainEvents()) react(event);
  syncMode();

  if (renderer) {
    renderer.draw({
      lens: run.lens,
      grid: run.grid,
      target: mode === MODE.play ? run.target : null,
      clock,
    });
  }
  if (mode === MODE.play || mode === MODE.pause) {
    panel.update(run.state, dt, mode === MODE.play && Boolean(run.target));
  }
}

document.getElementById('start-button').addEventListener('click', beginRun);
document.getElementById('retry-button').addEventListener('click', beginRun);
document.getElementById('resume-button').addEventListener('click', () => setPaused(false));
document.getElementById('pause-restart').addEventListener('click', beginRun);
document.getElementById('restart-button').addEventListener('click', beginRun);
document.getElementById('flip-button').addEventListener('click', () => run.flip());
document.getElementById('end-title-button').addEventListener('click', backToTitle);
document.getElementById('reset-best').addEventListener('click', () => {
  best = 0;
  writeBest(0);
  panel.toast('Best score cleared');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && run.state.mode === MODE.play) {
    run.setMode(MODE.pause);
    keys.releaseLock();
    syncMode();
  }
});

// A first world, so the title card hangs over a real quarry.
run.reset(titleSeed);
run.setMode(MODE.title);
titlePose();
syncMode();

if (shot) {
  panel.setHudVisible(false);
  stageShot(shot, run, panel);
  if (renderer) {
    renderer.warm(run.grid);
    renderer.draw({ lens: run.lens, grid: run.grid, target: run.target, clock: 1.6 });
    requestAnimationFrame(() => {
      renderer.warm(run.grid);
      renderer.draw({ lens: run.lens, grid: run.grid, target: run.target, clock: 1.6 });
      window.__shotReady = true;
    });
  } else {
    window.__shotReady = true;
  }
} else {
  requestAnimationFrame((now) => {
    lastFrame = now;
    frame(now);
  });
}

// Reachable from the screenshot harness, and handy in the console.
window.skyfall = { game: run, hud: panel };
