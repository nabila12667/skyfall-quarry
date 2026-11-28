// Keyboard and mouse: WASD walks, the mouse looks, left button mines, right button places, G
// flips gravity, and 1 to 4 pick a block. One-shot presses are latched until the loop takes
// them, so a quick click between two frames is never lost.
const GAMEPLAY_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'];
const PREVENT_DEFAULT = new Set([
  ...GAMEPLAY_KEYS, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab',
]);

export function createInput(canvas, handlers) {
  const keys = new Set();
  const pendingLook = { dx: 0, dy: 0 };
  let locked = false;
  let minePressed = false;
  let placePressed = false;
  let mineHeld = false;
  let placeHeld = false;
  let dragPointerId = null;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
      return;
    }
    keys.add(event.code);
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
    if (event.code === 'KeyG') handlers.onFlip();
    if (event.code === 'KeyR') handlers.onRestart();
    if (/^Digit[1-4]$/.test(event.code)) handlers.onSlot(Number(event.code.slice(5)) - 1);
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mineHeld = false;
    placeHeld = false;
  });

  window.addEventListener('mousemove', (event) => {
    if (!locked) return;
    pendingLook.dx += event.movementX || 0;
    pendingLook.dy += event.movementY || 0;
  });

  window.addEventListener('mousedown', (event) => {
    if (!locked) return;
    if (event.button === 0) {
      minePressed = true;
      mineHeld = true;
    } else if (event.button === 2) {
      placePressed = true;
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

  // Fallback for browsers or frames where pointer lock is unavailable: drag to look, click to play.
  canvas.addEventListener('pointerdown', (event) => {
    if (locked) return;
    dragPointerId = event.pointerId;
    canvas.setPointerCapture?.(dragPointerId);
    handlers.onCanvasPress?.();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (locked || dragPointerId === null) return;
    pendingLook.dx += event.movementX || 0;
    pendingLook.dy += event.movementY || 0;
  });
  canvas.addEventListener('pointerup', () => {
    dragPointerId = null;
  });

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) {
      mineHeld = false;
      placeHeld = false;
      keys.clear();
    }
    handlers.onLockChange?.(locked);
  });

  return {
    keys,
    get locked() {
      return locked;
    },
    requestLock() {
      if (canvas.requestPointerLock) canvas.requestPointerLock();
    },
    releaseLock() {
      if (document.exitPointerLock) document.exitPointerLock();
    },
    /** Take the mouse movement since the last frame and reset it. */
    takeLook() {
      const taken = { dx: pendingLook.dx, dy: pendingLook.dy };
      pendingLook.dx = 0;
      pendingLook.dy = 0;
      return taken;
    },
    /** Whether the mine button was clicked since the last frame. */
    takeMine() {
      const pressed = minePressed;
      minePressed = false;
      return pressed;
    },
    /** Whether the place button was clicked since the last frame. */
    takePlace() {
      const pressed = placePressed;
      placePressed = false;
      return pressed;
    },
    get mining() {
      return mineHeld;
    },
    get placing() {
      return placeHeld;
    },
    get sprinting() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    get wantsJump() {
      return keys.has('Space');
    },
    /** Forward and strafe as -1, 0 or 1 each. */
    axis() {
      let forward = 0;
      let strafe = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
      return { forward, strafe };
    },
  };
}
