/**
 * InputManager — Keyboard input handler for driving simulator.
 *
 * Tracks held keys and single-press toggle keys (V, M).
 * Call getInputs() each frame, then consumeToggles() to reset one-shot flags.
 */
export class InputManager {
  constructor() {
    // Held-key state (true while physically pressed)
    this._held = {
      KeyW: false,
      KeyS: false,
      ArrowUp: false,
      ArrowDown: false,
      ArrowLeft: false,
      ArrowRight: false,
      KeyA: false,
      KeyD: false,
      Space: false,
      Tab: false,
    };

    // Toggle flags — set once on keydown, cleared by consumeToggles()
    this._toggles = {
      viewToggle: false,   // V
      mute: false,         // M
    };

    // Bind listeners so we can remove them later if needed
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);

    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
  }

  _handleKeyDown(e) {
    if (e.code === 'Tab') {
      e.preventDefault();
    }

    if (e.code in this._held) {
      this._held[e.code] = true;
    }

    if (e.repeat) return;

    switch (e.code) {
      case 'KeyV':
        this._toggles.viewToggle = true;
        break;
      case 'KeyM':
        this._toggles.mute = true;
        break;
    }
  }

  _handleKeyUp(e) {
    if (e.code in this._held) {
      this._held[e.code] = false;
    }
  }

  /**
   * Returns the current input snapshot for car controls.
   */
  getInputs() {
    return {
      gas: this._held.KeyW || this._held.ArrowUp,
      brake: this._held.KeyS || this._held.ArrowDown,
      steerLeft: this._held.KeyA || this._held.ArrowLeft,
      steerRight: this._held.KeyD || this._held.ArrowRight,
      handbrake: this._held.Space,
      tabHeld: this._held.Tab,

      viewToggle: this._toggles.viewToggle,
      mute: this._toggles.mute,
    };
  }

  consumeToggles() {
    this._toggles.viewToggle = false;
    this._toggles.mute = false;
  }

  destroy() {
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
  }
}
