// The HUD and the three screens. Everything is DOM over the canvas: score, mined and placed
// counts, the skyglass pips, the gravity readout, the hull bar, the hotbar, and the title, pause
// and end cards.
import { BLOCKS, HOTBAR, MAX_HEALTH } from './config.js';

const $ = (id) => document.getElementById(id);

/** Hull fractions where the bar turns amber, then red. */
const HULL_WARN = 62;
const HULL_CRIT = 32;

/** A block colour nudged lighter at the top and darker at the bottom, for the hotbar swatch. */
function swatchGradient([r, g, b]) {
  const light = `${r * 255 + 26},${g * 255 + 26},${b * 255 + 26}`;
  const dark = `${r * 255 - 22},${g * 255 - 22},${b * 255 - 22}`;
  return `linear-gradient(160deg, rgb(${light}), rgb(${dark}))`;
}

export function createHud() {
  const el = {
    hud: $('hud'),
    score: $('score'),
    mined: $('mined'),
    placed: $('placed'),
    crystalCount: $('crystal-count'),
    pips: $('crystal-pips'),
    gravityBox: $('gravity-box'),
    gravityArrow: $('gravity-arrow'),
    gravityWord: $('gravity-word'),
    gravityHint: $('gravity-hint'),
    healthFill: $('health-fill'),
    healthText: $('health-text'),
    hotbar: $('hotbar'),
    toast: $('toast'),
    crosshair: $('crosshair'),
    vignette: $('vignette'),
    title: $('screen-title'),
    pause: $('screen-pause'),
    end: $('screen-end'),
    endTitle: $('end-title'),
    endSub: $('end-sub'),
    endEyebrow: $('end-eyebrow'),
    endScore: $('end-score'),
    endCrystals: $('end-crystals'),
    endMined: $('end-mined'),
    endTime: $('end-time'),
    endBest: $('end-best'),
  };

  let total = 0;
  let toastTime = 0;

  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';

    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(index + 1);

    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = swatchGradient(BLOCKS[id].color);

    const count = document.createElement('div');
    count.className = 'count';
    count.textContent = '0';

    slot.append(key, swatch, count);
    el.hotbar.append(slot);
    return { slot, count };
  });

  /** Rebuild the skyglass pips when a new world has a different shard count. */
  function setTotal(value) {
    if (value === total) return;
    total = value;
    el.pips.replaceChildren();
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('div');
      pip.className = 'pip';
      el.pips.append(pip);
    }
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  function showScreen(name) {
    el.title.classList.toggle('hidden', name !== 'title');
    el.pause.classList.toggle('hidden', name !== 'pause');
    el.end.classList.toggle('hidden', name !== 'end');
  }

  function showEnd(kind, state, best) {
    const won = kind === 'won';
    el.endEyebrow.textContent = won ? 'Run complete' : 'Run over';
    el.endTitle.textContent = won ? 'Quarry cleared' : 'Lost to the void';
    el.endSub.textContent = won
      ? 'Every skyglass shard is in your satchel. The islands are yours to rebuild — or to drop in on again.'
      : 'The void drained your hull. Flip gravity next time: falling upward is still a landing.';
    el.endScore.textContent = String(state.score);
    el.endCrystals.textContent = `${state.crystals} / ${state.total}`;
    el.endMined.textContent = String(state.mined);
    el.endTime.textContent = formatTime(state.time);
    el.endBest.textContent = best > 0 ? `Best score this browser: ${best}` : 'No best score yet — set one.';
    showScreen('end');
  }

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    toastTime = 1.9;
  }

  function update(state, dt, targetSolid) {
    el.score.textContent = String(state.score);
    el.mined.textContent = String(state.mined);
    el.placed.textContent = String(state.placed);
    el.crystalCount.textContent = `${state.crystals} / ${state.total}`;
    setTotal(state.total);

    const pips = el.pips.children;
    for (let i = 0; i < pips.length; i += 1) pips[i].classList.toggle('on', i < state.crystals);

    const gravityUp = state.gravity < 0;
    el.gravityBox.classList.toggle('up', gravityUp);
    el.gravityBox.classList.toggle('down', !gravityUp);
    el.gravityArrow.textContent = gravityUp ? '\u25B2' : '\u25BC';
    el.gravityWord.textContent = gravityUp ? 'GRAVITY UP' : 'GRAVITY DOWN';
    el.gravityHint.textContent = gravityUp ? 'G TO FALL DOWN' : 'G TO FALL UP';

    const hull = Math.max(0, Math.min(MAX_HEALTH, state.health));
    el.healthFill.style.width = `${(hull / MAX_HEALTH) * 100}%`;
    el.healthFill.classList.toggle('warn', hull < HULL_WARN && hull >= HULL_CRIT);
    el.healthFill.classList.toggle('crit', hull < HULL_CRIT);
    el.healthText.textContent = String(Math.ceil(hull));
    el.vignette.classList.toggle('hurt', state.inVoid || hull < HULL_CRIT);
    el.crosshair.classList.toggle('hot', Boolean(targetSolid));

    HOTBAR.forEach((id, index) => {
      slots[index].slot.classList.toggle('active', state.slot === index);
      slots[index].count.textContent = String(state.satchel[id] || 0);
    });

    if (toastTime > 0) {
      toastTime -= dt;
      if (toastTime <= 0) el.toast.classList.remove('show');
    }
  }

  return {
    update,
    setTotal,
    showScreen,
    showEnd,
    toast,
    formatTime,
    setHudVisible(visible) {
      el.hud.classList.toggle('hidden', !visible);
    },
  };
}
