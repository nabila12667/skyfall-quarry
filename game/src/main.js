// Boot and the single loop: read input, advance the game, paint the frame, refresh the HUD. The
// title, play, pause, win and lost screens all share this loop. ?shot=title|play|twist|void
// stages a scene for a screenshot and sets window.__shotReady instead of starting the loop.
import { BEST_KEY } from './config.js';
import { createRenderer } from './renderer.js';
import { createGame, MODE_LOST, MODE_PAUSE, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const initialSeed = Number.isInteger(seedParam) ? seedParam : ((Math.random() * 0xffffffff) >>> 0);

const canvas = document.getElementById('view');
const game = createGame();
const hud = createHud();
const audio = createAudio();

let renderer = null;
try {
  renderer = createRenderer(canvas);
} catch (error) {
  const lede = document.querySelector('#screen-title .lede');
  if (lede) lede.textContent = `This game needs WebGL, and the browser refused to start it: ${error.message}`;
}

let bestScore = loadBest();
let elapsed = 0;
let hurtCooldown = 0;
let shownMode = null;
let lastFrame = performance.now();

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function storeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // storage off: the best score lasts this visit only
  }
}

/** A fixed, cinematic view of both islands for the title screen, held to the right of the panel. */
function setTitlePose() {
  const body = game.player.body;
  const eye = [body.x - 27, body.y + 13, body.z + 26];
  const focus = [body.x + 2, body.y + 14, body.z - 2];
  const dx = focus[0] - eye[0];
  const dy = focus[1] - eye[1];
  const dz = focus[2] - eye[2];
  const length = Math.hypot(dx, dy, dz);
  game.camera.setPose(eye, Math.atan2(dx, dz) + 0.42, Math.asin(dy / length) - 0.06, 0);
}

function beginRun() {
  audio.ensure();
  const seed = ((Math.random() * 0xffffffff) >>> 0);
  game.startRun(seed);
  hud.setTotal(game.state.total);
  hud.showScreen(null);
  hud.setHudVisible(true);
  document.body.classList.add('playing');
  input.requestLock();
}

function backToTitle() {
  game.reset(initialSeed);
  game.setMode(MODE_TITLE);
  setTitlePose();
  syncMode();
}

function togglePause(paused) {
  if (paused && game.state.mode === MODE_PLAY) {
    game.setMode(MODE_PAUSE);
    input.releaseLock();
  } else if (!paused && game.state.mode === MODE_PAUSE) {
    game.setMode(MODE_PLAY);
    input.requestLock();
  }
}

const input = createInput(canvas, {
  onFlip() {
    if (game.state.mode === MODE_PLAY) game.flipGravity();
  },
  onRestart() {
    if (game.state.mode !== MODE_TITLE) beginRun();
  },
  onSlot(index) {
    if (game.state.mode === MODE_PLAY) game.selectSlot(index);
  },
  onWheel(delta) {
    if (game.state.mode === MODE_PLAY) game.cycleSlot(delta);
  },
  onLockChange(locked) {
    if (!locked && game.state.mode === MODE_PLAY) {
      game.setMode(MODE_PAUSE);
      syncMode();
    }
  },
  onCanvasPress() {
    if (game.state.mode === MODE_PLAY) input.requestLock();
  },
});

/** Show whichever screen and HUD state belongs to the game's current mode. */
function syncMode() {
  const mode = game.state.mode;
  if (mode === shownMode) return;
  shownMode = mode;

  if (mode === MODE_PLAY) {
    hud.showScreen(null);
    hud.setHudVisible(true);
    document.body.classList.add('playing');
  } else if (mode === MODE_PAUSE) {
    hud.showScreen('pause');
    hud.setHudVisible(true);
    document.body.classList.remove('playing');
  } else if (mode === MODE_TITLE) {
    hud.showScreen('title');
    hud.setHudVisible(false);
    document.body.classList.remove('playing');
  } else if (mode === MODE_WON || mode === MODE_LOST) {
    if (game.state.score > bestScore) {
      bestScore = game.state.score;
      storeBest(bestScore);
    }
    hud.setHudVisible(false);
    hud.showEnd(mode === MODE_WON ? 'won' : 'lost', game.state, bestScore);
    document.body.classList.remove('playing');
    input.releaseLock();
  }
}

function handleEvent(event) {
  switch (event.type) {
    case 'mine':
      audio.mine();
      break;
    case 'place':
      audio.place();
      break;
    case 'crystal':
      audio.crystal();
      hud.toast(event.text);
      break;
    case 'flip':
      audio.flip();
      hud.toast(event.text);
      break;
    case 'void':
      hud.toast(event.text);
      break;
    case 'empty':
      hud.toast('No blocks of that kind left — mine some more');
      break;
    case 'win':
      audio.win();
      break;
    case 'lose':
      audio.lose();
      break;
    default:
      break;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  elapsed += dt;

  const mode = game.state.mode;
  if (mode === MODE_PLAY) {
    const axes = input.axis();
    game.update(dt, {
      look: input.takeLook(),
      forward: axes.forward,
      strafe: axes.strafe,
      jump: input.wantsJump,
      sprint: input.sprinting,
      mine: input.takeMine() || input.mining,
      place: input.takePlace(),
    });
    if (game.state.inVoid) {
      hurtCooldown += dt;
      if (hurtCooldown > 0.85) {
        hurtCooldown = 0;
        audio.hurt();
      }
    } else {
      hurtCooldown = 0;
    }
  } else {
    // Drop any look or click that arrived while a modal screen was up.
    input.takeLook();
    input.takeMine();
    input.takePlace();
  }

  for (const event of game.drainEvents()) handleEvent(event);
  syncMode();

  if (renderer) {
    renderer.draw({
      camera: game.camera,
      worldData: game.world,
      target: mode === MODE_PLAY ? game.target : null,
      time: elapsed,
    });
  }
  if (mode === MODE_PLAY || mode === MODE_PAUSE) {
    hud.update(game.state, dt, Boolean(game.target) && mode === MODE_PLAY);
  }
}

document.getElementById('start-button').addEventListener('click', beginRun);
document.getElementById('retry-button').addEventListener('click', beginRun);
document.getElementById('resume-button').addEventListener('click', () => togglePause(false));
document.getElementById('pause-restart').addEventListener('click', beginRun);
document.getElementById('restart-button').addEventListener('click', beginRun);
document.getElementById('flip-button').addEventListener('click', () => game.flipGravity());
document.getElementById('end-title-button').addEventListener('click', backToTitle);
document.getElementById('reset-best').addEventListener('click', () => {
  bestScore = 0;
  storeBest(0);
  hud.toast('Best score cleared');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state.mode === MODE_PLAY) {
    game.setMode(MODE_PAUSE);
    input.releaseLock();
    syncMode();
  }
});

// A first world, so the title screen hangs over a real quarry.
game.reset(initialSeed);
game.setMode(MODE_TITLE);
setTitlePose();
syncMode();

if (shotName) {
  hud.setHudVisible(false);
  stageShot(shotName, game, hud);
  if (renderer) {
    renderer.warm(game.world);
    renderer.draw({ camera: game.camera, worldData: game.world, target: game.target, time: 1.6 });
    requestAnimationFrame(() => {
      renderer.warm(game.world);
      renderer.draw({ camera: game.camera, worldData: game.world, target: game.target, time: 1.6 });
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

// Keep a reference for the screenshot harness and for curious players.
window.skyfall = { game, hud };
