// panel.js — the HUD and the three card screens, all plain DOM above the canvas.
//
// The HUD is refreshed every frame from the run state: counters, skyglass pips, gravity readout,
// hull bar, hotbar and the hurt vignette. The title, pause and end cards are toggled by name; the
// end card is filled in once from the final state.
import { BLOCKS, HOTBAR, HULL_MAX } from './palette.js';

const byId = (id) => document.getElementById(id);

/** Hull values where the bar turns amber, then red. */
const HULL_WARN = 62;
const HULL_CRIT = 32;
/** Seconds a toast stays up. */
const TOAST_LIFE = 1.9;

/** A swatch colour: the block's own colour, lifted at the top edge and sunk at the bottom. */
function swatch(rgb) {
  const [r, g, b] = rgb;
  const top = `${Math.round(r * 255 + 26)},${Math.round(g * 255 + 26)},${Math.round(b * 255 + 26)}`;
  const bottom = `${Math.round(r * 255 - 22)},${Math.round(g * 255 - 22)},${Math.round(b * 255 - 22)}`;
  return `linear-gradient(165deg, rgb(${top}), rgb(${bottom}))`;
}

export function createPanel() {
  const node = {
    hud: byId('hud'),
    score: byId('score'),
    mined: byId('mined'),
    placed: byId('placed'),
    crystalCount: byId('crystal-count'),
    pips: byId('crystal-pips'),
    gravityBox: byId('gravity-box'),
    gravityArrow: byId('gravity-arrow'),
    gravityWord: byId('gravity-word'),
    gravityHint: byId('gravity-hint'),
    healthFill: byId('health-fill'),
    healthText: byId('health-text'),
    hotbar: byId('hotbar'),
    toast: byId('toast'),
    crosshair: byId('crosshair'),
    vignette: byId('vignette'),
    title: byId('screen-title'),
    pause: byId('screen-pause'),
    end: byId('screen-end'),
    endEyebrow: byId('end-eyebrow'),
    endTitle: byId('end-title'),
    endSub: byId('end-sub'),
    endScore: byId('end-score'),
    endCrystals: byId('end-crystals'),
    endMined: byId('end-mined'),
    endTime: byId('end-time'),
    endBest: byId('end-best'),
  };

  let pipCount = 0;
  let toastLeft = 0;

  // One hotbar slot per placeable block, built once: key hint, colour swatch, stack count.
  const slots = HOTBAR.map((id, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';

    const key = document.createElement('span');
    key.className = 'key';
    key.textContent = String(index + 1);

    const chip = document.createElement('div');
    chip.className = 'swatch';
    chip.style.background = swatch(BLOCKS[id].rgb);

    const count = document.createElement('div');
    count.className = 'count';
    count.textContent = '0';

    slot.append(key, chip, count);
    node.hotbar.append(slot);
    return { slot, count };
  });

  /** Rebuild the skyglass pips when a newly grown world has a different shard count. */
  function setTotal(total) {
    if (total === pipCount) return;
    pipCount = total;
    node.pips.replaceChildren();
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('div');
      pip.className = 'pip';
      node.pips.append(pip);
    }
  }

  function formatTime(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    const rest = whole % 60;
    return `${Math.floor(whole / 60)}:${String(rest).padStart(2, '0')}`;
  }

  function showScreen(name) {
    node.title.classList.toggle('hidden', name !== 'title');
    node.pause.classList.toggle('hidden', name !== 'pause');
    node.end.classList.toggle('hidden', name !== 'end');
  }

  /** Fill and reveal the end card. `kind` is 'won' or 'lost'. */
  function showEnd(kind, state, best) {
    const won = kind === 'won';
    node.endEyebrow.textContent = won ? 'Run complete' : 'Run over';
    node.endTitle.textContent = won ? 'Quarry cleared' : 'Lost to the void';
    node.endSub.textContent = won
      ? 'Every skyglass shard is in your satchel. The islands are yours to rebuild — or to drop in on again.'
      : 'The void drained your hull. Flip gravity next time: falling upward is still a landing.';
    node.endScore.textContent = String(state.score);
    node.endCrystals.textContent = `${state.crystals} / ${state.total}`;
    node.endMined.textContent = String(state.mined);
    node.endTime.textContent = formatTime(state.time);
    node.endBest.textContent = best > 0 ? `Best score this browser: ${best}` : 'No best score yet — set one.';
    showScreen('end');
  }

  function toast(text) {
    node.toast.textContent = text;
    node.toast.classList.add('show');
    toastLeft = TOAST_LIFE;
  }

  /** Refresh every live readout. `hot` marks whether the crosshair has a block under it. */
  function update(state, dt, hot) {
    node.score.textContent = String(state.score);
    node.mined.textContent = String(state.mined);
    node.placed.textContent = String(state.placed);
    node.crystalCount.textContent = `${state.crystals} / ${state.total}`;
    setTotal(state.total);

    const pips = node.pips.children;
    for (let i = 0; i < pips.length; i += 1) pips[i].classList.toggle('on', i < state.crystals);

    const rising = state.gravity < 0;
    node.gravityBox.classList.toggle('up', rising);
    node.gravityBox.classList.toggle('down', !rising);
    node.gravityArrow.textContent = rising ? '\u25B2' : '\u25BC';
    node.gravityWord.textContent = rising ? 'GRAVITY UP' : 'GRAVITY DOWN';
    node.gravityHint.textContent = rising ? 'G TO FALL DOWN' : 'G TO FALL UP';

    let hull = state.health;
    if (hull < 0) hull = 0;
    if (hull > HULL_MAX) hull = HULL_MAX;
    node.healthFill.style.width = `${(hull / HULL_MAX) * 100}%`;
    node.healthFill.classList.toggle('warn', hull < HULL_WARN && hull >= HULL_CRIT);
    node.healthFill.classList.toggle('crit', hull < HULL_CRIT);
    node.healthText.textContent = String(Math.ceil(hull));
    node.vignette.classList.toggle('hurt', Boolean(state.inVoid) || hull < HULL_CRIT);
    node.crosshair.classList.toggle('hot', Boolean(hot));

    HOTBAR.forEach((id, index) => {
      slots[index].slot.classList.toggle('active', state.slot === index);
      slots[index].count.textContent = String(state.satchel[id] || 0);
    });

    if (toastLeft > 0) {
      toastLeft -= dt;
      if (toastLeft <= 0) node.toast.classList.remove('show');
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
      node.hud.classList.toggle('hidden', !visible);
    },
  };
}
