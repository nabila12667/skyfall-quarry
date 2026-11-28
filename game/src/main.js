// main.js — boot, the frame loop, and the wiring between modules.
//
// One loop serves title, play, pause, win and lose. It reads input, advances the session, paints
// the frame and refreshes the HUD. A ?shot=title|play|twist|void query instead stages a scene and
// raises window.__shotReady for the screenshot harness.

import { SAVE_KEY } from './tuning.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createStage } from './gfx.js';
import { createSession, PHASE } from './session.js';
import { stageScene } from './diorama.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seeded = Number.parseInt(params.get('seed') ?? '', 10);
const titleSeed = Number.isInteger(seeded) ? seeded : (Math.random() * 0xffffffff) >>> 0;

const canvas = document.getElementById('view');
const session = createSession();
const hud = createHud();
const audio = createAudio();

let stage = null;
try {
  stage = createStage(canvas);
} catch (error) {
  const lede = document.getElementById('intro-lede');
  if (lede) {
    lede.textContent = `This game needs WebGL, and the browser refused to start it: ${error.message}`;
  }
}

let best = readBest();
let clock = 0;
let hurtBeat = 0;
let shownPhase = null;
let lastFrame = performance.now();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(SAVE_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(SAVE_KEY, String(value));
  } catch {
    // Storage is off; the best score only lasts as long as this visit.
  }
}

/** Hold the title camera beside the card, looking across both islands. */
function titlePose() {
  const body = session.avatar.body;
  const eye = [body.x - 27, body.y + 13, body.z + 26];
  const focus = [body.x + 2, body.y + 14, body.z - 2];
  const dx = focus[0] - eye[0];
  const dy = focus[1] - eye[1];
  const dz = focus[2] - eye[2];
  const length = Math.hypot(dx, dy, dz);
  session.view.pose(eye, Math.atan2(dx, dz) + 0.42, Math.asin(dy / length) - 0.06, 0);
}

function beginRun() {
  audio.ensure();
  session.start((Math.random() * 0xffffffff) >>> 0);
  hud.setTotal(session.state.total);
  hud.setScreen(null);
  hud.setVisible(true);
  document.body.classList.add('playing');
  input.requestLock();
}

function backToTitle() {
  session.reset(titleSeed);
  session.setPhase(PHASE.title);
  titlePose();
  syncPhase();
}

function setPaused(paused) {
  if (paused && session.state.phase === PHASE.play) {
    session.setPhase(PHASE.paused);
    input.releaseLock();
  } else if (!paused && session.state.phase === PHASE.paused) {
    session.setPhase(PHASE.play);
    input.requestLock();
  }
}

const input = createInput(canvas, {
  onFlip() {
    if (session.state.phase === PHASE.play) session.flip();
  },
  onRestart() {
    if (session.state.phase !== PHASE.title) beginRun();
  },
  onSlot(index) {
    if (session.state.phase === PHASE.play) session.choose(index);
  },
  onWheel(delta) {
    if (session.state.phase === PHASE.play) session.scroll(delta);
  },
  onLockChange(locked) {
    if (!locked && session.state.phase === PHASE.play) {
      session.setPhase(PHASE.paused);
      syncPhase();
    }
  },
  onCanvasPress() {
    if (session.state.phase === PHASE.play) input.requestLock();
  },
});

/** Show the screen and HUD state that belongs to the session's current phase. */
function syncPhase() {
  const phase = session.state.phase;
  if (phase === shownPhase) return;
  shownPhase = phase;

  if (phase === PHASE.play) {
    hud.setScreen(null);
    hud.setVisible(true);
    document.body.classList.add('playing');
  } else if (phase === PHASE.paused) {
    hud.setScreen('break');
    hud.setVisible(true);
    document.body.classList.remove('playing');
  } else if (phase === PHASE.title) {
    hud.setScreen('intro');
    hud.setVisible(false);
    document.body.classList.remove('playing');
  } else {
    if (session.state.score > best) {
      best = session.state.score;
      saveBest(best);
    }
    hud.setVisible(false);
    hud.showFinal(phase === PHASE.won ? 'won' : 'lost', session.state, best);
    document.body.classList.remove('playing');
    input.releaseLock();
  }
}

/** Turn one session event into sound and a line of feedback. */
function react(event) {
  switch (event.type) {
    case 'mine':
      audio.mine();
      break;
    case 'place':
      audio.place();
      break;
    case 'crystal':
      audio.crystal();
      hud.flash(event.text);
      break;
    case 'flip':
      audio.flip();
      hud.flash(event.text);
      break;
    case 'void':
      hud.flash(event.text);
      break;
    case 'empty':
      hud.flash('No blocks of that kind left — mine some more');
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
  clock += dt;

  const phase = session.state.phase;
  if (phase === PHASE.play) {
    const axes = input.axis();
    session.update(dt, {
      look: input.takeLook(),
      forward: axes.forward,
      strafe: axes.strafe,
      jump: input.wantsJump,
      sprint: input.sprinting,
      mine: input.takeMine() || input.mining,
      place: input.takePlace(),
    });

    if (session.state.inVoid) {
      hurtBeat += dt;
      if (hurtBeat > 0.85) {
        hurtBeat = 0;
        audio.hurt();
      }
    } else {
      hurtBeat = 0;
    }
  } else {
    // Drop look and clicks that arrived while a card was up.
    input.takeLook();
    input.takeMine();
    input.takePlace();
  }

  for (const event of session.drainEvents()) react(event);
  syncPhase();

  if (stage) {
    stage.paint({
      view: session.view,
      volume: session.volume,
      target: phase === PHASE.play ? session.target : null,
      time: clock,
    });
  }
  if (phase === PHASE.play || phase === PHASE.paused) {
    hud.refresh(session.state, dt, phase === PHASE.play && Boolean(session.target));
  }
}

document.getElementById('play-button').addEventListener('click', beginRun);
document.getElementById('retry-button').addEventListener('click', beginRun);
document.getElementById('resume-button').addEventListener('click', () => setPaused(false));
document.getElementById('pause-restart').addEventListener('click', beginRun);
document.getElementById('restart-button').addEventListener('click', beginRun);
document.getElementById('flip-button').addEventListener('click', () => session.flip());
document.getElementById('title-button').addEventListener('click', backToTitle);
document.getElementById('clear-best').addEventListener('click', () => {
  best = 0;
  saveBest(0);
  hud.flash('Best score cleared');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && session.state.phase === PHASE.play) {
    session.setPhase(PHASE.paused);
    input.releaseLock();
    syncPhase();
  }
});

// A first world, so the title card hangs over a real quarry.
session.reset(titleSeed);
session.setPhase(PHASE.title);
titlePose();
syncPhase();

if (shot) {
  hud.setVisible(false);
  stageScene(shot, session, hud);
  if (stage) {
    stage.preload(session.volume);
    stage.paint({ view: session.view, volume: session.volume, target: session.target, time: 1.6 });
    requestAnimationFrame(() => {
      stage.preload(session.volume);
      stage.paint({ view: session.view, volume: session.volume, target: session.target, time: 1.6 });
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
window.skyfall = { game: session, hud };
