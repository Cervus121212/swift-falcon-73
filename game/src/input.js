// Keyboard and pointer input. Held keys drive the car; one-shot presses
// (start, pause, restart) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const BRAKE = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);

export function createInput(target) {
  const held = new Set();
  let actions = 0;

  function press(event, set, flag) {
    if (!set.has(event.code)) return false;
    if (flag !== 0) {
      if (!event.repeat) actions |= flag;
    } else {
      held.add(event.code);
    }
    event.preventDefault();
    return true;
  }

  window.addEventListener('keydown', (event) => {
    if (press(event, CONFIRM, ACTION_CONFIRM)) return;
    if (press(event, PAUSE, ACTION_PAUSE)) return;
    if (press(event, RESTART, ACTION_RESTART)) return;
    if (press(event, UP, 0)) return;
    if (press(event, DOWN, 0)) return;
    if (press(event, LEFT, 0)) return;
    if (press(event, RIGHT, 0)) return;
    // Space is the handbrake while racing and the start button on the title
    // and results screens: the loop only reads CONFIRM off the race, so a
    // handbrake tap mid-race never restarts anything.
    if (event.code === 'Space') {
      held.add(event.code);
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => held.clear());
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    if (event.target && event.target.id === 'game') event.preventDefault();
  });

  const has = (set) => [...set].some((code) => held.has(code));

  return {
    /** The driving input for this frame. */
    drive() {
      return {
        throttle: has(UP) ? 1 : has(DOWN) ? -1 : 0,
        steer: (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0),
        brake: has(BRAKE) && has(UP),
        handbrake: has(BRAKE) && !has(UP),
      };
    },
    /** Space alone counts as the handbrake while racing. */
    handbrakeHeld() {
      return has(BRAKE);
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
