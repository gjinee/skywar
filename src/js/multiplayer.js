/**
 * SKYWAR Flight Simulator — Multiplayer Client
 *
 * Manages the WebSocket connection to the SKYWAR multiplayer server,
 * providing throttled state transmission (10 Hz), event callbacks,
 * and convenience accessors for player metadata.
 *
 * Usage:
 *   import { MultiplayerClient } from './multiplayer.js';
 *   const mp = new MultiplayerClient('ws://localhost:8765');
 *   mp.onPlayers((players) => { ... });
 *   mp.onKill((kill) => { ... });
 *   mp.sendState({ lat, lon, alt, heading, pitch, roll, speed, throttle });
 */

export class MultiplayerClient {
  /**
   * @param {string} url  WebSocket server URL, e.g. "ws://localhost:8765"
   */
  constructor(url) {
    /** @private */ this._url = url;
    /** @private */ this._ws = null;
    /** @private */ this._playerId = null;
    /** @private */ this._playerCount = 0;
    /** @private */ this._players = {};
    /** @private */ this._connected = false;
    /** @private */ this._reconnectTimer = null;
    /** @private */ this._reconnectDelay = 2000; // ms

    // Callbacks
    /** @private */ this._onPlayersCallbacks = [];
    /** @private */ this._onKillCallbacks = [];
    /** @private */ this._onConnectCallbacks = [];
    /** @private */ this._onDisconnectCallbacks = [];
    /** @private */ this._onLeaderboardCallbacks = [];

    // Throttle bookkeeping for sendState (10 Hz = 100 ms)
    /** @private */ this._sendInterval = 100;
    /** @private */ this._lastSendTime = 0;
    /** @private */ this._pendingState = null;
    /** @private */ this._sendTimer = null;

    this._connect();
  }

  // -----------------------------------------------------------------------
  // Connection management
  // -----------------------------------------------------------------------

  /** @private */
  _connect() {
    if (this._ws) {
      try { this._ws.close(); } catch (_) { /* ignore */ }
    }

    this._ws = new WebSocket(this._url);

    this._ws.addEventListener('open', () => {
      this._connected = true;
      console.log('[MultiplayerClient] Connected to', this._url);
      if (this._reconnectTimer) {
        clearTimeout(this._reconnectTimer);
        this._reconnectTimer = null;
      }
    });

    this._ws.addEventListener('message', (event) => {
      this._handleMessage(event.data);
    });

    this._ws.addEventListener('close', () => {
      this._connected = false;
      this._playerId = null;
      console.warn('[MultiplayerClient] Disconnected');
      this._onDisconnectCallbacks.forEach((cb) => cb());
      this._scheduleReconnect();
    });

    this._ws.addEventListener('error', (err) => {
      console.error('[MultiplayerClient] WebSocket error:', err);
    });
  }

  /** @private */
  _scheduleReconnect() {
    if (this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      console.log('[MultiplayerClient] Attempting reconnect...');
      this._connect();
    }, this._reconnectDelay);
  }

  // -----------------------------------------------------------------------
  // Inbound message handling
  // -----------------------------------------------------------------------

  /** @private */
  _handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (_) {
      return;
    }

    switch (msg.type) {
      case 'welcome':
        this._playerId = msg.id;
        this._playerCount = msg.playerCount || 0;
        console.log(`[MultiplayerClient] Assigned ID: ${this._playerId}`);
        this._onConnectCallbacks.forEach((cb) => cb(this._playerId));
        break;

      case 'players':
        this._players = msg.players || {};
        this._playerCount = Object.keys(this._players).length;
        this._onPlayersCallbacks.forEach((cb) => cb(this._players));
        break;

      case 'kill':
        this._onKillCallbacks.forEach((cb) => cb({
          attacker: msg.attacker,
          victim: msg.victim,
        }));
        break;

      case 'playerLeft':
        delete this._players[msg.id];
        this._playerCount = Object.keys(this._players).length;
        break;

      case 'leaderboard':
        this._onLeaderboardCallbacks.forEach((cb) => cb(msg.leaderboard));
        break;

      case 'fire':
        // Could be forwarded to a renderer — expose via optional callback
        break;

      default:
        break;
    }
  }

  // -----------------------------------------------------------------------
  // Outbound — sendState (throttled to 10 Hz)
  // -----------------------------------------------------------------------

  /**
   * Send the local player's flight state to the server.
   * Internally throttled to 10 Hz; calls between ticks are coalesced
   * so only the most recent state is transmitted.
   *
   * @param {{ lat: number, lon: number, alt: number, heading: number,
   *           pitch: number, roll: number, speed: number, throttle: number }} state
   */
  sendState(state) {
    this._pendingState = state;

    const now = performance.now();
    const elapsed = now - this._lastSendTime;

    if (elapsed >= this._sendInterval) {
      this._flushState(now);
    } else if (!this._sendTimer) {
      // Schedule a flush for the remaining time in this tick window
      this._sendTimer = setTimeout(() => {
        this._sendTimer = null;
        this._flushState(performance.now());
      }, this._sendInterval - elapsed);
    }
  }

  /** @private */
  _flushState(now) {
    if (!this._pendingState) return;
    this._lastSendTime = now;
    this._send({
      type: 'state',
      lat: this._pendingState.lat,
      lon: this._pendingState.lon,
      alt: this._pendingState.alt,
      heading: this._pendingState.heading,
      pitch: this._pendingState.pitch,
      roll: this._pendingState.roll,
      speed: this._pendingState.speed,
      throttle: this._pendingState.throttle,
    });
    this._pendingState = null;
  }

  // -----------------------------------------------------------------------
  // Outbound — fire / hit / leaderboard
  // -----------------------------------------------------------------------

  /**
   * Notify the server that this player fired a weapon.
   *
   * @param {{ lat: number, lon: number, alt: number,
   *           heading: number, pitch: number }} state
   */
  sendFire(state) {
    this._send({
      type: 'fire',
      lat: state.lat,
      lon: state.lon,
      alt: state.alt,
      heading: state.heading,
      pitch: state.pitch,
    });
  }

  /**
   * Report that this player's projectile hit another player.
   *
   * @param {string} targetId  The victim's player ID
   */
  sendHit(targetId) {
    this._send({ type: 'hit', targetId });
  }

  /**
   * Request the current leaderboard from the server.
   * Listen for results via {@link onLeaderboard}.
   */
  requestLeaderboard() {
    this._send({ type: 'leaderboard' });
  }

  /** @private */
  _send(obj) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._ws.send(JSON.stringify(obj));
    }
  }

  // -----------------------------------------------------------------------
  // Callback registration
  // -----------------------------------------------------------------------

  /**
   * Register a callback invoked on every player-state broadcast.
   * @param {function(Object<string, object>): void} callback
   */
  onPlayers(callback) {
    this._onPlayersCallbacks.push(callback);
  }

  /**
   * Register a callback invoked when a kill occurs.
   * @param {function({attacker: string, victim: string}): void} callback
   */
  onKill(callback) {
    this._onKillCallbacks.push(callback);
  }

  /**
   * Register a callback invoked when the connection is established
   * and the player ID has been assigned.
   * @param {function(string): void} callback
   */
  onConnect(callback) {
    this._onConnectCallbacks.push(callback);
    // Fire immediately if already connected
    if (this._playerId) callback(this._playerId);
  }

  /**
   * Register a callback invoked when the connection drops.
   * @param {function(): void} callback
   */
  onDisconnect(callback) {
    this._onDisconnectCallbacks.push(callback);
  }

  /**
   * Register a callback invoked when a leaderboard response arrives.
   * @param {function(Array): void} callback
   */
  onLeaderboard(callback) {
    this._onLeaderboardCallbacks.push(callback);
  }

  // -----------------------------------------------------------------------
  // Accessors
  // -----------------------------------------------------------------------

  /**
   * @returns {string|null} The player ID assigned by the server, or null
   *                        if not yet connected.
   */
  getPlayerId() {
    return this._playerId;
  }

  /**
   * @returns {number} Number of players currently online.
   */
  getPlayerCount() {
    return this._playerCount;
  }

  /**
   * @returns {boolean} True if the WebSocket is currently open.
   */
  isConnected() {
    return this._connected;
  }

  /**
   * @returns {Object<string, object>} The latest player state snapshot
   *          received from the server.
   */
  getPlayers() {
    return this._players;
  }

  // -----------------------------------------------------------------------
  // Teardown
  // -----------------------------------------------------------------------

  /**
   * Close the connection and stop any pending timers.
   */
  disconnect() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._sendTimer) {
      clearTimeout(this._sendTimer);
      this._sendTimer = null;
    }
    if (this._ws) {
      this._ws.close();
      this._ws = null;
    }
    this._connected = false;
    this._playerId = null;
  }
}
