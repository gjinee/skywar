/* ============================================================
   FLIGHT SIMULATOR HUD - DOM Construction & State Management
   ============================================================ */

export class HUD {
  constructor() {
    this._soundOn = true;
    this._killFeedTimers = [];
    this._onViewSelect = null;

    this._createScanlines();
    this._createOverlay();
    this._createTopBar();
    this._createLeftPanel();
    this._createCrosshair();
    this._createRightPanel();
    this._createBottomLeft();
    this._createViewSelector();
    this._createHPBar();
    this._createKillFeed();
  }

  /* ----------------------------------------------------------
     DOM Construction (private)
     ---------------------------------------------------------- */

  _createScanlines() {
    const el = document.createElement('div');
    el.id = 'scanlines';
    document.body.appendChild(el);
  }

  _createOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'hud-overlay';
    document.body.appendChild(this.overlay);
  }

  _createTopBar() {
    const bar = document.createElement('div');
    bar.id = 'hud-top-bar';
    bar.innerHTML = `
      <div class="controls-hint">
        <span>W/S</span>: Throttle &nbsp;|&nbsp;
        <span>A/D</span>: Rudder &nbsp;|&nbsp;
        <span>Arrows</span>: Roll + Pitch &nbsp;|&nbsp;
        <span>Space</span>: Fire &nbsp;|&nbsp;
        <span>V</span>: View (8 modes) &nbsp;|&nbsp;
        <span>Scroll</span>: Zoom
      </div>
      <div class="location-indicator" id="hud-location"></div>
    `;
    this.overlay.appendChild(bar);
  }

  _createLeftPanel() {
    const panel = document.createElement('div');
    panel.id = 'hud-left-panel';

    // Speed indicator
    const speedBox = this._makeInfoBox('AIRSPEED', '0', 'KTS');
    speedBox.id = 'hud-speed-box';
    this._speedValue = speedBox.querySelector('.hud-value');
    panel.appendChild(speedBox);

    // Altitude indicator
    const altBox = this._makeInfoBox('ALTITUDE', '0', 'FT');
    altBox.id = 'hud-alt-box';
    this._altValue = altBox.querySelector('.hud-value');
    panel.appendChild(altBox);

    // Throttle bar
    const throttleBox = document.createElement('div');
    throttleBox.className = 'hud-info-box';
    throttleBox.id = 'hud-throttle-box';
    throttleBox.innerHTML = `
      <div class="hud-label">THROTTLE</div>
      <div class="throttle-pct">0%</div>
      <div class="throttle-bar-container">
        <div class="throttle-bar-fill"></div>
      </div>
    `;
    this._throttlePct = throttleBox.querySelector('.throttle-pct');
    this._throttleFill = throttleBox.querySelector('.throttle-bar-fill');
    panel.appendChild(throttleBox);

    // Vertical speed indicator
    const vsiBox = document.createElement('div');
    vsiBox.className = 'hud-info-box';
    vsiBox.id = 'hud-vsi-box';
    vsiBox.innerHTML = `
      <div class="hud-label">V/S</div>
      <div class="vsi-value zero">0 <span class="hud-unit">FPM</span></div>
    `;
    this._vsiValue = vsiBox.querySelector('.vsi-value');
    panel.appendChild(vsiBox);

    this.overlay.appendChild(panel);
  }

  _makeInfoBox(label, value, unit) {
    const box = document.createElement('div');
    box.className = 'hud-info-box';
    box.innerHTML = `
      <div class="hud-label">${label}</div>
      <div>
        <span class="hud-value">${value}</span>
        <span class="hud-unit">${unit}</span>
      </div>
    `;
    return box;
  }

  _createCrosshair() {
    const ch = document.createElement('div');
    ch.id = 'hud-crosshair';
    // SVG crosshair: thin lines with gap in center, small center circle
    ch.innerHTML = `
      <svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
        <!-- Top line -->
        <line x1="40" y1="4" x2="40" y2="30" />
        <!-- Bottom line -->
        <line x1="40" y1="50" x2="40" y2="76" />
        <!-- Left line -->
        <line x1="4" y1="40" x2="30" y2="40" />
        <!-- Right line -->
        <line x1="50" y1="40" x2="76" y2="40" />
        <!-- Center circle -->
        <circle cx="40" cy="40" r="4" />
        <!-- Outer ring -->
        <circle cx="40" cy="40" r="36" opacity="0.25" />
      </svg>
    `;
    this.overlay.appendChild(ch);
  }

  _createRightPanel() {
    const panel = document.createElement('div');
    panel.id = 'hud-right-panel';

    // Online players
    const onlineBox = document.createElement('div');
    onlineBox.className = 'hud-info-box';
    onlineBox.id = 'hud-online-box';
    onlineBox.innerHTML = `
      <div class="hud-label">STATUS</div>
      <div class="hud-value"><span class="live-dot"></span><span class="online-count">1</span> ONLINE</div>
    `;
    this._onlineCount = onlineBox.querySelector('.online-count');
    panel.appendChild(onlineBox);

    // Score display
    const scoreBox = document.createElement('div');
    scoreBox.className = 'hud-info-box';
    scoreBox.id = 'hud-score-box';
    scoreBox.innerHTML = `
      <div class="hud-label">SCORE</div>
      <div class="score-row">
        <div class="score-item">
          <span class="score-num score-kills">0</span>
          <span class="score-label">Kills</span>
        </div>
        <div class="score-item">
          <span class="score-num score-deaths">0</span>
          <span class="score-label">Deaths</span>
        </div>
      </div>
    `;
    this._scoreKills = scoreBox.querySelector('.score-kills');
    this._scoreDeaths = scoreBox.querySelector('.score-deaths');
    panel.appendChild(scoreBox);

    // Leaderboard
    const lbBox = document.createElement('div');
    lbBox.className = 'hud-info-box';
    lbBox.id = 'hud-leaderboard-box';
    lbBox.innerHTML = `
      <div class="leaderboard-title">LEADERBOARD</div>
      <ul class="leaderboard-list"></ul>
    `;
    this._leaderboardList = lbBox.querySelector('.leaderboard-list');
    panel.appendChild(lbBox);

    this.overlay.appendChild(panel);
  }

  _createBottomLeft() {
    const container = document.createElement('div');
    container.id = 'hud-bottom-left';

    // Share Location button
    const shareBtn = document.createElement('button');
    shareBtn.className = 'hud-btn';
    shareBtn.id = 'hud-share-btn';
    shareBtn.textContent = '[ SHARE LOCATION ]';
    shareBtn.addEventListener('click', () => {
      this._onShareLocation();
    });
    container.appendChild(shareBtn);

    // Sound toggle
    const soundBtn = document.createElement('button');
    soundBtn.className = 'hud-btn active';
    soundBtn.id = 'hud-sound-btn';
    soundBtn.textContent = 'SOUND: ON';
    soundBtn.addEventListener('click', () => {
      this.toggleSound();
    });
    this._soundBtn = soundBtn;
    container.appendChild(soundBtn);

    this.overlay.appendChild(container);
  }

  _createViewSelector() {
    const container = document.createElement('div');
    container.id = 'hud-view-selector';

    const modes = [
      { key: 'CHASE_CLOSE', label: 'CHASE' },
      { key: 'CHASE_FAR', label: 'FAR' },
      { key: 'COCKPIT', label: 'COCKPIT' },
      { key: 'SIDE_LEFT', label: 'LEFT' },
      { key: 'SIDE_RIGHT', label: 'RIGHT' },
      { key: 'TOP_DOWN', label: 'TOP' },
      { key: 'ORBIT', label: 'ORBIT' },
      { key: 'FREE', label: 'FREE' },
    ];

    modes.forEach((mode, i) => {
      const btn = document.createElement('button');
      btn.className = 'view-btn' + (i === 0 ? ' active' : '');
      btn.dataset.mode = mode.key;
      btn.textContent = mode.label;
      btn.addEventListener('click', () => {
        container.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (this._onViewSelect) this._onViewSelect(mode.key);
      });
      container.appendChild(btn);
    });

    this._viewSelector = container;
    this.overlay.appendChild(container);
  }

  /**
   * Highlight the given camera mode in the view selector.
   * @param {string} modeKey
   */
  setActiveView(modeKey) {
    if (!this._viewSelector) return;
    this._viewSelector.querySelectorAll('.view-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === modeKey);
    });
  }

  /**
   * Set callback for view mode selection.
   * @param {Function} callback — receives mode key string
   */
  onViewSelect(callback) {
    this._onViewSelect = callback;
  }

  _createHPBar() {
    const container = document.createElement('div');
    container.id = 'hud-hp-container';
    container.innerHTML = `
      <div class="hp-label">
        <span>HULL INTEGRITY</span>
        <span class="hp-pct">100%</span>
      </div>
      <div id="hud-hp-bar-track">
        <div id="hud-hp-bar-fill"></div>
      </div>
    `;
    this._hpPct = container.querySelector('.hp-pct');
    this._hpFill = container.querySelector('#hud-hp-bar-fill');
    this.overlay.appendChild(container);
  }

  _createKillFeed() {
    const feed = document.createElement('div');
    feed.id = 'hud-kill-feed';
    this._killFeed = feed;
    this.overlay.appendChild(feed);
  }

  /* ----------------------------------------------------------
     Public API
     ---------------------------------------------------------- */

  /**
   * Update HUD from flight state object.
   * Expected shape:
   * {
   *   speed: number,        // knots
   *   altitude: number,     // feet
   *   throttle: number,     // 0-1
   *   verticalSpeed: number,// feet per minute
   *   hp: number,           // 0-100
   *   kills: number,
   *   deaths: number
   * }
   */
  update(state) {
    if (state.speed !== undefined) {
      this._speedValue.textContent = Math.round(state.speed);
    }

    if (state.altitude !== undefined) {
      this._altValue.textContent = Math.round(state.altitude).toLocaleString();
    }

    if (state.throttle !== undefined) {
      const pct = Math.round(state.throttle * 100);
      this._throttlePct.textContent = `${pct}%`;
      this._throttleFill.style.width = `${pct}%`;
    }

    if (state.verticalSpeed !== undefined) {
      const vs = Math.round(state.verticalSpeed);
      const sign = vs > 0 ? '+' : '';
      let cls = 'zero';
      if (vs > 0) cls = 'positive';
      else if (vs < 0) cls = 'negative';
      this._vsiValue.className = `vsi-value ${cls}`;
      this._vsiValue.innerHTML = `${sign}${vs} <span class="hud-unit">FPM</span>`;
    }

    if (state.hp !== undefined) {
      const hp = Math.max(0, Math.min(100, Math.round(state.hp)));
      this._hpPct.textContent = `${hp}%`;
      this._hpFill.style.width = `${hp}%`;

      // Color thresholds
      this._hpFill.classList.remove('hp-warning', 'hp-critical');
      if (hp <= 25) {
        this._hpFill.classList.add('hp-critical');
        this._hpPct.style.color = 'var(--hud-red)';
      } else if (hp <= 50) {
        this._hpFill.classList.add('hp-warning');
        this._hpPct.style.color = 'var(--hud-orange)';
      } else {
        this._hpPct.style.color = 'var(--hud-green)';
      }
    }

    if (state.kills !== undefined) {
      this._scoreKills.textContent = state.kills;
    }

    if (state.deaths !== undefined) {
      this._scoreDeaths.textContent = state.deaths;
    }
  }

  /**
   * Set the location name shown in the top bar.
   * @param {string} name
   */
  setLocation(name) {
    const el = document.getElementById('hud-location');
    if (el) el.textContent = name;
  }

  /**
   * Set the online player count display.
   * @param {number} count
   */
  setOnlinePlayers(count) {
    this._onlineCount.textContent = count;
  }

  /**
   * Set leaderboard entries.
   * @param {Array<{name: string, kills: number, deaths: number}>} entries
   */
  setLeaderboard(entries) {
    this._leaderboardList.innerHTML = '';
    entries.forEach((entry, i) => {
      const li = document.createElement('li');
      li.className = 'leaderboard-entry';
      const kd = entry.deaths > 0
        ? (entry.kills / entry.deaths).toFixed(1)
        : entry.kills.toFixed(1);
      li.innerHTML = `
        <span class="lb-rank">${i + 1}.</span>
        <span class="lb-name">${this._escapeHTML(entry.name)}</span>
        <span class="lb-score">${entry.kills}K / ${entry.deaths}D</span>
      `;
      this._leaderboardList.appendChild(li);
    });
  }

  /**
   * Show a temporary kill feed notification.
   * @param {string} message - e.g. "PlayerA destroyed PlayerB"
   * @param {number} [duration=4000] - ms before fading out
   */
  showKillFeed(message, duration = 4000) {
    const entry = document.createElement('div');
    entry.className = 'kill-feed-entry';
    entry.innerHTML = `<span class="kill-icon">\u2718</span> ${this._escapeHTML(message)}`;
    this._killFeed.prepend(entry);

    // Cap visible entries at 5
    while (this._killFeed.children.length > 5) {
      this._killFeed.removeChild(this._killFeed.lastChild);
    }

    // Schedule fade-out and removal
    const timer = setTimeout(() => {
      entry.classList.add('fade-out');
      setTimeout(() => {
        if (entry.parentNode) {
          entry.parentNode.removeChild(entry);
        }
      }, 500);
    }, duration);

    this._killFeedTimers.push(timer);
  }

  /**
   * Toggle the sound indicator ON/OFF.
   * @returns {boolean} Current sound state after toggle.
   */
  toggleSound() {
    this._soundOn = !this._soundOn;
    this._soundBtn.textContent = this._soundOn ? 'SOUND: ON' : 'SOUND: OFF';
    if (this._soundOn) {
      this._soundBtn.classList.add('active');
    } else {
      this._soundBtn.classList.remove('active');
    }
    return this._soundOn;
  }

  /**
   * Get current sound state.
   * @returns {boolean}
   */
  get soundOn() {
    return this._soundOn;
  }

  /**
   * Set a callback for the Share Location button.
   * @param {Function} callback
   */
  onShareLocation(callback) {
    this._onShareLocation = callback;
  }

  /* ----------------------------------------------------------
     Internal helpers
     ---------------------------------------------------------- */

  _onShareLocation() {
    // Default no-op; overridden by onShareLocation(callback)
  }

  _escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /**
   * Remove the HUD from the DOM and clean up timers.
   */
  destroy() {
    this._killFeedTimers.forEach(t => clearTimeout(t));
    this._killFeedTimers = [];

    const scanlines = document.getElementById('scanlines');
    if (scanlines) scanlines.remove();

    if (this.overlay) {
      this.overlay.remove();
      this.overlay = null;
    }
  }
}
