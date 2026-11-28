// input.js — keyboard, mouse and pointer lock.
//
// Movement keys are kept as a live set. One-shot actions (flip, restart, belt pick) fire on the
// keydown and go straight to a handler. Mouse movement and clicks are latched until a frame takes
// them, so a click landing between two frames is not lost. If pointer lock is unavailable, drag on
// the canvas to look around.

const MOVEMENT_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);
const PREVENTED_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab',
]);

export function createInput(canvas, handlers) {
  const pressed = new Set();
  const look = { dx: 0, dy: 0 };

  let locked = false;
  let dragId = null;
  let mineClick = false;
  let placeClick = false;
  let mineHeld = false;
  let placeHeld = false;

  function forgetButtons() {
    mineClick = false;
    placeClick = false;
    mineHeld = false;
    placeHeld = false;
  }

  /** Numbers 1 through 4 pick a belt slot; nothing else does. */
  function slotFrom(code) {
    if (!code.startsWith('Digit')) return -1;
    const digit = Number(code.slice(5));
    return digit >= 1 && digit <= 4 ? digit - 1 : -1;
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (MOVEMENT_KEYS.has(event.code) || PREVENTED_KEYS.has(event.code)) event.preventDefault();
      return;
    }

    pressed.add(event.code);
    if (PREVENTED_KEYS.has(event.code)) event.preventDefault();

    if (event.code === 'KeyG') handlers.onFlip();
    else if (event.code === 'KeyR') handlers.onRestart();
    else {
      const slot = slotFrom(event.code);
      if (slot >= 0) handlers.onSlot(slot);
    }
  });

  window.addEventListener('keyup', (event) => {
    pressed.delete(event.code);
  });

  // Losing focus mid-press would otherwise leave a key or button stuck down.
  window.addEventListener('blur', () => {
    pressed.clear();
    forgetButtons();
  });

  window.addEventListener('mousemove', (event) => {
    if (!locked) return;
    look.dx += event.movementX || 0;
    look.dy += event.movementY || 0;
  });

  window.addEventListener('mousedown', (event) => {
    if (!locked) return;
    if (event.button === 0) {
      mineClick = true;
      mineHeld = true;
    } else if (event.button === 2) {
      placeClick = true;
      placeHeld = true;
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) mineHeld = false;
    if (event.button === 2) placeHeld = false;
  });

  window.addEventListener('wheel', (event) => {
    if (!locked) return;
    handlers.onWheel(event.deltaY > 0 ? 1 : -1);
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  // Without pointer lock, dragging the canvas still turns the view.
  canvas.addEventListener('pointerdown', (event) => {
    if (locked) return;
    dragId = event.pointerId;
    canvas.setPointerCapture?.(dragId);
    handlers.onCanvasPress?.();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (locked || dragId === null) return;
    look.dx += event.movementX || 0;
    look.dy += event.movementY || 0;
  });

  canvas.addEventListener('pointerup', () => {
    dragId = null;
  });

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) {
      forgetButtons();
      pressed.clear();
    }
    handlers.onLockChange?.(locked);
  });

  return {
    pressed,
    get locked() {
      return locked;
    },
    requestLock() {
      canvas.requestPointerLock?.();
    },
    releaseLock() {
      document.exitPointerLock?.();
    },
    /** Mouse movement gathered since the last frame. */
    takeLook() {
      const taken = { dx: look.dx, dy: look.dy };
      look.dx = 0;
      look.dy = 0;
      return taken;
    },
    takeMine() {
      const clicked = mineClick;
      mineClick = false;
      return clicked;
    },
    takePlace() {
      const clicked = placeClick;
      placeClick = false;
      return clicked;
    },
    get mining() {
      return mineHeld;
    },
    get sprinting() {
      return pressed.has('ShiftLeft') || pressed.has('ShiftRight');
    },
    get wantsJump() {
      return pressed.has('Space');
    },
    /** Walk axes: forward and strafe each -1, 0 or 1. */
    axis() {
      let forward = 0;
      let strafe = 0;
      if (pressed.has('KeyW') || pressed.has('ArrowUp')) forward += 1;
      if (pressed.has('KeyS') || pressed.has('ArrowDown')) forward -= 1;
      if (pressed.has('KeyD') || pressed.has('ArrowRight')) strafe += 1;
      if (pressed.has('KeyA') || pressed.has('ArrowLeft')) strafe -= 1;
      return { forward, strafe };
    },
  };
}
