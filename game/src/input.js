// input.js — keyboard state. One place owns the key map so the game loop,
// menus and the debug API all read the same truth. Arrow keys + WASD drive;
// Space is the handbrake (drift); P/Esc pause; M mute; R restart; Enter confirm.
const KEYMAP = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  drift: ['Space'],
};

export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set(); // edge-triggered, consumed once per frame
    this._onDown = (e) => {
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
      // Keep arrows/space from scrolling the page while racing.
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    };
    this._onUp = (e) => this.held.delete(e.code);
    window.addEventListener('keydown', this._onDown);
    window.addEventListener('keyup', this._onUp);
    window.addEventListener('blur', () => this.held.clear());
  }

  down(name) {
    return KEYMAP[name].some((c) => this.held.has(c));
  }
  /** True once for the frame the key went down; call once per frame per key. */
  wasPressed(code) {
    return this.pressed.has(code);
  }
  endFrame() {
    this.pressed.clear();
  }

  /** Driving input for this frame: throttle -1..1, steer -1..1, drift bool. */
  drive() {
    const throttle = (this.down('up') ? 1 : 0) - (this.down('down') ? 0.85 : 0);
    const steer = (this.down('left') ? -1 : 0) + (this.down('right') ? 1 : 0);
    return { throttle, steer, drift: this.down('drift') };
  }
}
