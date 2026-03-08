/**
 * CITYRIDE Driving Simulator — Multiplayer Client
 *
 * Manages the WebSocket connection to the multiplayer server,
 * providing throttled state transmission (10 Hz) and event callbacks.
 */

export class MultiplayerClient {
  constructor(url) {
    this._url = url;
    this._ws = null;
    this._playerId = null;
    this._playerCount = 0;
    this._players = {};
    this._connected = false;
    this._reconnectTimer = null;
    this._reconnectDelay = 2000;

    this._onPlayersCallbacks = [];
    this._onConnectCallbacks = [];
    this._onDisconnectCallbacks = [];

    this._sendInterval = 100;
    this._lastSendTime = 0;
    this._pendingState = null;
    this._sendTimer = null;

    this._connect();
  }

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

  _scheduleReconnect() {
    if (this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      console.log('[MultiplayerClient] Attempting reconnect...');
      this._connect();
    }, this._reconnectDelay);
  }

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

      case 'playerLeft':
        delete this._players[msg.id];
        this._playerCount = Object.keys(this._players).length;
        break;

      default:
        break;
    }
  }

  sendState(state) {
    this._pendingState = state;

    const now = performance.now();
    const elapsed = now - this._lastSendTime;

    if (elapsed >= this._sendInterval) {
      this._flushState(now);
    } else if (!this._sendTimer) {
      this._sendTimer = setTimeout(() => {
        this._sendTimer = null;
        this._flushState(performance.now());
      }, this._sendInterval - elapsed);
    }
  }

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

  _send(obj) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._ws.send(JSON.stringify(obj));
    }
  }

  onPlayers(callback) { this._onPlayersCallbacks.push(callback); }

  onConnect(callback) {
    this._onConnectCallbacks.push(callback);
    if (this._playerId) callback(this._playerId);
  }

  onDisconnect(callback) { this._onDisconnectCallbacks.push(callback); }

  getPlayerId() { return this._playerId; }
  getPlayerCount() { return this._playerCount; }
  isConnected() { return this._connected; }
  getPlayers() { return this._players; }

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
