// hud.js — the in-run readouts and the three card screens, as plain DOM above the canvas.
//
// refresh() is called every frame and paints the run state: counters, shard pips, gravity card,
// hull bar, belt slots and the hurt vignette. The cards are toggled by name; the final card is
// filled once from the finished state.

import { BELT, HULL_MAX, MATERIALS } from './tuning.js';

const id = (name) => document.getElementById(name);

/** Hull values at which the bar turns amber, then red. */
const WARN_AT = 62;
const CRIT_AT = 32;
/** Seconds a toast line stays up. */
const FLASH_LIFE = 1.9;

/** A belt swatch: the material's colour, lifted at the top and sunk at the bottom. */
function swatch(rgb) {
  const [r, g, b] = rgb;
  const high = `${Math.round(r * 255 + 26)},${Math.round(g * 255 + 26)},${Math.round(b * 255 + 26)}`;
  const low = `${Math.round(r * 255 - 22)},${Math.round(g * 255 - 22)},${Math.round(b * 255 - 22)}`;
  return `linear-gradient(165deg, rgb(${high}), rgb(${low}))`;
}

export function createHud() {
  const node = {
    hud: id('hud'),
    score: id('score-value'),
    mined: id('mined-value'),
    placed: id('placed-value'),
    shardCount: id('shard-count'),
    pips: id('shard-pips'),
    gravityCard: id('gravity-card'),
    gravityGlyph: id('gravity-glyph'),
    gravityLabel: id('gravity-label'),
    gravityHint: id('gravity-hint'),
    hullFill: id('hull-fill'),
    hullNumber: id('hull-number'),
    belt: id('belt'),
    toast: id('toast'),
    reticle: id('reticle'),
    vignette: id('vignette'),
    intro: id('screen-intro'),
    breakCard: id('screen-break'),
    final: id('screen-final'),
    finalEyebrow: id('final-eyebrow'),
    finalHeading: id('final-heading'),
    finalLede: id('final-lede'),
    finalScore: id('final-score'),
    finalShards: id('final-shards'),
    finalMined: id('final-mined'),
    finalClock: id('final-clock'),
    finalBest: id('final-best'),
  };

  let pips = 0;
  let flashLeft = 0;

  // One belt slot per placeable material, built once: key hint, colour chip, stack count.
  const slots = BELT.map((materialId, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';

    const key = document.createElement('span');
    key.className = 'slot-key';
    key.textContent = String(index + 1);

    const chip = document.createElement('div');
    chip.className = 'slot-chip';
    chip.style.background = swatch(MATERIALS[materialId].rgb);

    const count = document.createElement('div');
    count.className = 'slot-count';
    count.textContent = '0';

    slot.append(key, chip, count);
    node.belt.append(slot);
    return { slot, count };
  });

  /** Rebuild the shard pips when a freshly grown world has a different shard total. */
  function setTotal(total) {
    if (total === pips) return;
    pips = total;
    node.pips.replaceChildren();
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('div');
      pip.className = 'pip';
      node.pips.append(pip);
    }
  }

  function clockText(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  /** Show at most one card. Pass null for no card at all. */
  function setScreen(name) {
    node.intro.classList.toggle('hidden', name !== 'intro');
    node.breakCard.classList.toggle('hidden', name !== 'break');
    node.final.classList.toggle('hidden', name !== 'final');
  }

  /** Fill in and reveal the final card. `kind` is 'won' or 'lost'. */
  function showFinal(kind, state, best) {
    const won = kind === 'won';
    node.finalEyebrow.textContent = won ? 'Run complete' : 'Run over';
    node.finalHeading.textContent = won ? 'Quarry cleared' : 'Lost to the void';
    node.finalLede.textContent = won
      ? 'Every skyglass shard is in your satchel. The islands are yours to rebuild — or to drop in on again.'
      : 'The void drained your hull. Flip gravity next time: falling upward is still a landing.';
    node.finalScore.textContent = String(state.score);
    node.finalShards.textContent = `${state.crystals} / ${state.total}`;
    node.finalMined.textContent = String(state.mined);
    node.finalClock.textContent = clockText(state.time);
    node.finalBest.textContent = best > 0
      ? `Best score this browser: ${best}`
      : 'No best score yet — set one.';
    setScreen('final');
  }

  function flash(text) {
    node.toast.textContent = text;
    node.toast.classList.add('show');
    flashLeft = FLASH_LIFE;
  }

  /** Refresh every live readout. `hot` says whether the reticle has a block under it. */
  function refresh(state, dt, hot) {
    node.score.textContent = String(state.score);
    node.mined.textContent = String(state.mined);
    node.placed.textContent = String(state.placed);
    node.shardCount.textContent = `${state.crystals} / ${state.total}`;
    setTotal(state.total);

    const found = node.pips.children;
    for (let i = 0; i < found.length; i += 1) found[i].classList.toggle('on', i < state.crystals);

    const rising = state.gravity < 0;
    node.gravityCard.classList.toggle('up', rising);
    node.gravityCard.classList.toggle('down', !rising);
    node.gravityGlyph.textContent = rising ? '\u25B2' : '\u25BC';
    node.gravityLabel.textContent = rising ? 'GRAVITY UP' : 'GRAVITY DOWN';
    node.gravityHint.textContent = rising ? 'G TO FALL DOWN' : 'G TO FALL UP';

    const hull = Math.max(0, Math.min(HULL_MAX, state.health));
    node.hullFill.style.width = `${(hull / HULL_MAX) * 100}%`;
    node.hullFill.classList.toggle('warn', hull < WARN_AT && hull >= CRIT_AT);
    node.hullFill.classList.toggle('crit', hull < CRIT_AT);
    node.hullNumber.textContent = String(Math.ceil(hull));
    node.vignette.classList.toggle('hurt', Boolean(state.inVoid) || hull < CRIT_AT);
    node.reticle.classList.toggle('hot', Boolean(hot));

    BELT.forEach((materialId, index) => {
      slots[index].slot.classList.toggle('active', state.slot === index);
      slots[index].count.textContent = String(state.satchel[materialId] || 0);
    });

    if (flashLeft > 0) {
      flashLeft -= dt;
      if (flashLeft <= 0) node.toast.classList.remove('show');
    }
  }

  return {
    refresh,
    setTotal,
    setScreen,
    showFinal,
    flash,
    clockText,
    setVisible(visible) {
      node.hud.classList.toggle('hidden', !visible);
    },
    flashVisible: () => flashLeft > 0,
  };
}
