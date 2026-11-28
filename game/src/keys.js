// keys.js — keyboard, mouse and pointer-lock glue.
//
// Movement keys are read as a live set; actions (flip, restart, hotbar pick) fire once on the
// keydown and go straight to the handlers. Mouse movement and clicks are latched while the game
// is in pointer lock, so a click that lands between two frames is still delivered. When pointer
// lock is unavailable, dragging on the canvas looks around instead.
const MOVEMENT = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);
const SWALLOWED = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab',
]);

export function createKeys(canvas, handlers) {
  const held = new Set();
  const lookBuffer = { dx: 0, dy: 0 };

  let locked = false;
  let mineClicked = false;
  let placeClicked = false;
  let mineDown = false;
  let placeDown = false;
  let dragging = null;

  function isMoving(event) {
    return MOVEMENT.has(event.code) || SWALLOWED.has(event.code);
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (isMoving(event)) event.preventDefault();
      return;
    }
    held.add(event.code);
    if (SWALLOWED.has(event.code)) event.preventDefault();

    if (event.code === 'KeyG') handlers.onFlip();
    if (event.code === 'KeyR') handlers.onRestart();
    if (event.code.length === 6 && event.code.startsWith('Digit')) {
      const digit = Number(event.code.slice(5));
      if (digit >= 1 && digit <= 4) handlers.onSlot(digit - 1);
    }
  });

  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });

  // Losing focus mid-press would otherwise leave a key or a button stuck down.
  window.addEventListener('blur', () => {
    held.clear();
    mineDown = false;
    placeDown = false;
  });

  window.addEventListener('mousemove', (event) => {
    if (!locked) return;
    lookBuffer.dx += event.movementX || 0;
    lookBuffer.dy += event.movementY || 0;
  });

  window.addEventListener('mousedown', (event) => {
    if (!locked) return;
    if (event.button === 0) {
      mineClicked = true;
      mineDown = true;
    } else if (event.button === 2) {
      placeClicked = true;
      placeDown = true;
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) mineDown = false;
    if (event.button === 2) placeDown = false;
  });

  window.addEventListener('wheel', (event) => {
    if (!locked) return;
    handlers.onWheel(event.deltaY > 0 ? 1 : -1);
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  // Without pointer lock, a drag on the canvas still turns the view.
  canvas.addEventListener('pointerdown', (event) => {
    if (locked) return;
    dragging = event.pointerId;
    canvas.setPointerCapture?.(dragging);
    handlers.onCanvasPress?.();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (locked || dragging === null) return;
    lookBuffer.dx += event.movementX || 0;
    lookBuffer.dy += event.movementY || 0;
  });

  canvas.addEventListener('pointerup', () => {
    dragging = null;
  });

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) {
      mineDown = false;
      placeDown = false;
      held.clear();
    }
    handlers.onLockChange?.(locked);
  });

  return {
    held,
    get locked() {
      return locked;
    },
    requestLock() {
      canvas.requestPointerLock?.();
    },
    releaseLock() {
      document.exitPointerLock?.();
    },
    /** Take the mouse movement gathered since the last frame. */
    takeLook() {
      const taken = { dx: lookBuffer.dx, dy: lookBuffer.dy };
      lookBuffer.dx = 0;
      lookBuffer.dy = 0;
      return taken;
    },
    takeMine() {
      const clicked = mineClicked;
      mineClicked = false;
      return clicked;
    },
    takePlace() {
      const clicked = placeClicked;
      placeClicked = false;
      return clicked;
    },
    get mining() {
      return mineDown;
    },
    get placing() {
      return placeDown;
    },
    get sprinting() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
    get wantsJump() {
      return held.has('Space');
    },
    /** Walk axes: forward and strafe each -1, 0 or 1. */
    axis() {
      let forward = 0;
      let strafe = 0;
      if (held.has('KeyW') || held.has('ArrowUp')) forward += 1;
      if (held.has('KeyS') || held.has('ArrowDown')) forward -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) strafe += 1;
      if (held.has('KeyA') || held.has('ArrowLeft')) strafe -= 1;
      return { forward, strafe };
    },
  };
}
