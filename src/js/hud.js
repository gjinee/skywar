/* ============================================================
   DRIVING SIMULATOR HUD - DOM Construction & State Management
   ============================================================ */

export class HUD {
  constructor() {
    this._soundOn = true;
    this._onViewSelect = null;
    this._notifyTimers = [];

    this._createScanlines();
    this._createOverlay();
    this._createTopBar();
    this._createLeftPanel();
    this._createRightPanel();
    this._createBottomLeft();
    this._createViewSelector();
    this._createNotifyFeed();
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
        <span>W/&uarr;</span>: Gas &nbsp;|&nbsp;
        <span>S/&darr;</span>: Brake &nbsp;|&nbsp;
        <span>A/D/&larr;/&rarr;</span>: Steer &nbsp;|&nbsp;
        <span>Space</span>: Handbrake &nbsp;|&nbsp;
        <span>V</span>: View &nbsp;|&nbsp;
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
    const speedBox = this._makeInfoBox('SPEED', '0', 'KM/H');
    speedBox.id = 'hud-speed-box';
    this._speedValue = speedBox.querySelector('.hud-value');
    panel.appendChild(speedBox);

    // Gear indicator
    const gearBox = document.createElement('div');
    gearBox.className = 'hud-info-box';
    gearBox.id = 'hud-gear-box';
    gearBox.innerHTML = `
      <div class="hud-label">GEAR</div>
      <div class="gear-indicator gear-D">D</div>
    `;
    this._gearIndicator = gearBox.querySelector('.gear-indicator');
    panel.appendChild(gearBox);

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

    // RPM gauge
    const rpmBox = document.createElement('div');
    rpmBox.className = 'hud-info-box';
    rpmBox.id = 'hud-rpm-box';
    rpmBox.innerHTML = `
      <div class="hud-label">RPM</div>
      <div class="rpm-value">0</div>
      <div class="rpm-bar-container">
        <div class="rpm-bar-fill"></div>
      </div>
    `;
    this._rpmValue = rpmBox.querySelector('.rpm-value');
    this._rpmFill = rpmBox.querySelector('.rpm-bar-fill');
    panel.appendChild(rpmBox);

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

  _createNotifyFeed() {
    const feed = document.createElement('div');
    feed.id = 'hud-notify-feed';
    this._notifyFeed = feed;
    this.overlay.appendChild(feed);
  }

  /* ----------------------------------------------------------
     Public API
     ---------------------------------------------------------- */

  setActiveView(modeKey) {
    if (!this._viewSelector) return;
    this._viewSelector.querySelectorAll('.view-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === modeKey);
    });
  }

  onViewSelect(callback) {
    this._onViewSelect = callback;
  }

  /**
   * Update HUD from car state.
   * { speed: km/h, gear: 'D'/'R'/'N', throttle: 0-1, rpm: 0-8000 }
   */
  update(state) {
    if (state.speed !== undefined) {
      this._speedValue.textContent = Math.abs(Math.round(state.speed));
    }

    if (state.gear !== undefined) {
      this._gearIndicator.textContent = state.gear;
      this._gearIndicator.className = `gear-indicator gear-${state.gear}`;
    }

    if (state.throttle !== undefined) {
      const pct = Math.round(state.throttle * 100);
      this._throttlePct.textContent = `${pct}%`;
      this._throttleFill.style.width = `${pct}%`;
    }

    if (state.rpm !== undefined) {
      this._rpmValue.textContent = Math.round(state.rpm);
      const pct = Math.min(100, (state.rpm / 8000) * 100);
      this._rpmFill.style.width = `${pct}%`;
      // Red zone above 6000 RPM
      if (state.rpm > 6000) {
        this._rpmFill.classList.add('rpm-redzone');
      } else {
        this._rpmFill.classList.remove('rpm-redzone');
      }
    }
  }

  setLocation(name) {
    const el = document.getElementById('hud-location');
    if (el) el.textContent = name;
  }

  setOnlinePlayers(count) {
    this._onlineCount.textContent = count;
  }

  /**
   * Show a temporary notification (e.g. camera mode change).
   */
  showNotify(message, duration = 2000) {
    const entry = document.createElement('div');
    entry.className = 'notify-entry';
    entry.textContent = message;
    this._notifyFeed.prepend(entry);

    while (this._notifyFeed.children.length > 3) {
      this._notifyFeed.removeChild(this._notifyFeed.lastChild);
    }

    const timer = setTimeout(() => {
      entry.classList.add('fade-out');
      setTimeout(() => {
        if (entry.parentNode) entry.parentNode.removeChild(entry);
      }, 500);
    }, duration);

    this._notifyTimers.push(timer);
  }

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

  get soundOn() {
    return this._soundOn;
  }

  onShareLocation(callback) {
    this._onShareLocation = callback;
  }

  _onShareLocation() {
    // Default no-op; overridden by onShareLocation(callback)
  }

  _escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  destroy() {
    this._notifyTimers.forEach(t => clearTimeout(t));
    this._notifyTimers = [];

    const scanlines = document.getElementById('scanlines');
    if (scanlines) scanlines.remove();

    if (this.overlay) {
      this.overlay.remove();
      this.overlay = null;
    }
  }
}
