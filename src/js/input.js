/**
 * InputManager — Keyboard input handler for flight simulator.
 *
 * Tracks held keys and single-press toggle keys (V, K, M).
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
      engineToggle: false, // K
      mute: false,         // M
    };

    // Bind listeners so we can remove them later if needed
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);

    document.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('keyup', this._onKeyUp);
  }

  /* ------------------------------------------------------------------ */
  /*  Internal handlers                                                  */
  /* ------------------------------------------------------------------ */

  _handleKeyDown(e) {
    // Prevent default for Tab so the browser doesn't shift focus
    if (e.code === 'Tab') {
      e.preventDefault();
    }

    // Held keys
    if (e.code in this._held) {
      this._held[e.code] = true;
    }

    // Toggle keys — only fire on the initial press, not on repeat
    if (e.repeat) return;

    switch (e.code) {
      case 'KeyV':
        this._toggles.viewToggle = true;
        break;
      case 'KeyK':
        this._toggles.engineToggle = true;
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

  /* ------------------------------------------------------------------ */
  /*  Public API                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Returns the current input snapshot.
   * Toggle flags (viewToggle, engineToggle, mute) remain true until
   * consumeToggles() is called.
   */
  getInputs() {
    return {
      throttleUp: this._held.KeyW,
      throttleDown: this._held.KeyS,
      pitchUp: this._held.ArrowUp,
      pitchDown: this._held.ArrowDown,
      rollLeft: this._held.ArrowLeft,
      rollRight: this._held.ArrowRight,
      yawLeft: this._held.KeyA,
      yawRight: this._held.KeyD,
      fire: this._held.Space,
      tabHeld: this._held.Tab,

      viewToggle: this._toggles.viewToggle,
      engineToggle: this._toggles.engineToggle,
      mute: this._toggles.mute,
    };
  }

  /**
   * Reset one-shot toggle flags. Call once per frame after you have
   * acted on the toggle values returned by getInputs().
   */
  consumeToggles() {
    this._toggles.viewToggle = false;
    this._toggles.engineToggle = false;
    this._toggles.mute = false;
  }

  /**
   * Remove event listeners (cleanup).
   */
  destroy() {
    document.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('keyup', this._onKeyUp);
  }
}
