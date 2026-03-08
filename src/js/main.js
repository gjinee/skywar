// ============================================================
// SKYWAR - Main Entry Point
// CesiumJS + Three.js Hybrid Flight Simulator
// ============================================================

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.js';
import { FlightEngine } from './flight.js';
import { AirshipFlightEngine } from './flight-airship.js';
import { Aircraft } from './aircraft.js';
import { Airship } from './airship.js';
import { InputManager } from './input.js';
import { CameraManager } from './camera.js';
import { HUD } from './hud.js';
import { MultiplayerClient } from './multiplayer.js';
import { MinimapSystem } from './minimap.js';

// --- Cesium Ion Token (from WORLDVIEW project) ---
Cesium.Ion.defaultAccessToken =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiI3OWM1NTM2MC0xYWNhLTQ1ODktODNkZi0yY2JjYmNkZmM4ZGMiLCJpZCI6Mzk5NTY4LCJpYXQiOjE3NzI4NDk3ODl9.6UPVmkl95a8c8NfHTAbLreveci7-ax0NftY9LyZXTmo";

// --- Spawn Locations (famous landmarks) ---
// Spawn positions: placed so the landmark appears to the front-left.
// heading = initial compass bearing (degrees)
const LOCATIONS = {
  seoul:     { name: 'Seoul',         lat: 37.520,  lon: 127.120,  alt: 500,  heading: 300, desc: 'Lotte Tower ahead-left' },
  london:    { name: 'London',        lat: 51.510,  lon: -0.100,   alt: 400,  heading: 250, desc: 'Big Ben & London Eye' },
  newyork:   { name: 'New York',      lat: 40.670,  lon: -74.020,  alt: 500,  heading: 315, desc: 'Statue of Liberty ahead-left' },
  paris:     { name: 'Paris',         lat: 48.850,  lon: 2.310,    alt: 400,  heading: 300, desc: 'Eiffel Tower ahead-left' },
  sydney:    { name: 'Sydney',        lat: -33.870, lon: 151.230,  alt: 400,  heading: 280, desc: 'Opera House & Harbour Bridge' },
  tokyo:     { name: 'Tokyo',         lat: 35.650,  lon: 139.760,  alt: 500,  heading: 310, desc: 'Tokyo Tower & Skytree' },
  dubai:     { name: 'Dubai',         lat: 25.180,  lon: 55.260,   alt: 800,  heading: 30,  desc: 'Burj Khalifa ahead-left' },
  rome:      { name: 'Rome',          lat: 41.900,  lon: 12.505,   alt: 400,  heading: 260, desc: 'Colosseum ahead-left' },
  sanfran:   { name: 'San Francisco', lat: 37.830,  lon: -122.490, alt: 400,  heading: 135, desc: 'Golden Gate Bridge ahead-left' },
  rio:       { name: 'Rio de Janeiro',lat: -22.960, lon: -43.200,  alt: 500,  heading: 310, desc: 'Cristo Redentor ahead-left' },
};

// Default spawn
let SPAWN = LOCATIONS.seoul;
let AIRCRAFT_TYPE = 'jet'; // 'jet' or 'airship'

// --- WebSocket server ---
const WS_URL = `ws://${location.hostname || 'localhost'}:8765`;

// --- State ---
let cesiumViewer = null;
let threeRenderer = null;
let threeScene = null;
let threeCamera = null;
let flightEngine = null;
let aircraft = null;
let inputManager = null;
let cameraManager = null;
let hud = null;
let mp = null;
let minimap = null;
let lastTime = 0;
let googleTileset = null;
let lastFireTime = 0;
let lastMinimapTime = 0;
const FIRE_RATE_MS = 100; // 10 rounds per second
const MINIMAP_INTERVAL_MS = 200; // update minimaps at ~5 Hz

// Other players: { playerId: { aircraft: Aircraft, lastState: {...} } }
const otherPlayers = {};

// Scratch variables (reused each frame to avoid GC pressure)
const _scratch = {
  cartesian: new Cesium.Cartesian3(),
  enuPos: new Cesium.Cartesian3(),
  transform: new Cesium.Matrix4(),
  invTransform: new Cesium.Matrix4(),
  dirENU: new Cesium.Cartesian3(),
  upENU: new Cesium.Cartesian3(),
};

// Reusable Three.js vectors
const _threeDir = new THREE.Vector3();
const _threeUp = new THREE.Vector3();
const _threeTarget = new THREE.Vector3();

// ============================================================
// INITIALIZATION
// ============================================================

async function init() {
  updateLoading("INITIALIZING CESIUM ENGINE...");

  // 1. Create Cesium Viewer
  cesiumViewer = new Cesium.Viewer("cesiumContainer", {
    terrain: Cesium.Terrain.fromWorldTerrain({ requestVertexNormals: true }),
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shadows: false,
    shouldAnimate: true,
    msaaSamples: 1,
    requestRenderMode: false,
  });

  // Remove Cesium credits clutter
  cesiumViewer.cesiumWidget.creditContainer.style.display = "none";

  // Enable depth test against terrain
  cesiumViewer.scene.globe.depthTestAgainstTerrain = true;

  // Improve terrain detail
  cesiumViewer.scene.globe.maximumScreenSpaceError = 1.5; // default 2, lower = sharper terrain
  cesiumViewer.scene.globe.tileCacheSize = 1000;          // cache more terrain tiles

  // Better rendering quality
  cesiumViewer.scene.fog.enabled = true;
  cesiumViewer.scene.fog.density = 0.00015;               // subtle distance fog

  updateLoading("LOADING PHOTOREALISTIC 3D TILES...");

  // 2. Add Google Photorealistic 3D Tiles
  try {
    googleTileset = await Cesium.Cesium3DTileset.fromIonAssetId(2275207, {
      maximumScreenSpaceError: 4,          // lower = sharper (default 16, was 8)
      maximumMemoryUsage: 1024,            // MB — allow more tile caching
      preloadWhenHidden: true,             // preload tiles behind camera
      preferLeaves: true,                  // prefer leaf tiles (highest detail)
      skipLevelOfDetail: true,             // skip intermediate LODs for faster loading
      immediatelyLoadDesiredLevelOfDetail: true,
    });
    cesiumViewer.scene.primitives.add(googleTileset);
  } catch (e) {
    console.warn("Google 3D Tiles failed to load, using terrain only:", e);
  }

  updateLoading("INITIALIZING THREE.JS OVERLAY...");

  // 3. Setup Three.js overlay
  initThreeJS();

  updateLoading("SPAWNING AIRCRAFT...");

  // 4. Init game systems
  if (AIRCRAFT_TYPE === 'airship') {
    flightEngine = new AirshipFlightEngine(SPAWN.lat, SPAWN.lon, SPAWN.alt, SPAWN.heading || 0);
    aircraft = new Airship(threeScene);
  } else {
    flightEngine = new FlightEngine(SPAWN.lat, SPAWN.lon, SPAWN.alt, SPAWN.heading || 0);
    aircraft = new Aircraft(threeScene);
  }
  inputManager = new InputManager();
  cameraManager = new CameraManager(cesiumViewer, AIRCRAFT_TYPE);
  hud = new HUD();
  hud.setLocation(SPAWN.name.toUpperCase());

  // View selector: click to change camera mode
  hud._onViewSelect = (modeKey) => {
    cameraManager.setMode(modeKey);
    const mode = cameraManager.getCurrentMode();
    cesiumViewer.scene.screenSpaceCameraController.enableInputs = (mode === 'FREE');
  };

  // 5. Connect multiplayer
  updateLoading("CONNECTING TO SERVER...");
  mp = new MultiplayerClient(WS_URL);
  initMultiplayer();

  // 6. Init dual minimaps
  updateLoading("INITIALIZING MINIMAPS...");
  minimap = new MinimapSystem(cesiumViewer);

  // 7. Set initial camera (facing same direction as spawn heading)
  cesiumViewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(SPAWN.lon, SPAWN.lat, SPAWN.alt + 50),
    orientation: {
      heading: Cesium.Math.toRadians(SPAWN.heading || 0),
      pitch: Cesium.Math.toRadians(-15),
      roll: 0,
    },
  });

  // Disable default camera controls (we manage camera ourselves)
  cesiumViewer.scene.screenSpaceCameraController.enableInputs = false;

  updateLoading(`SYSTEMS ONLINE — ${SPAWN.name.toUpperCase()} — ${mp.isConnected() ? "MULTIPLAYER" : "OFFLINE"}`);

  // Hide loading screen
  setTimeout(() => {
    const loadingEl = document.getElementById("loading-screen");
    if (loadingEl) {
      loadingEl.classList.add("hidden");
      setTimeout(() => loadingEl.remove(), 1000);
    }
  }, 500);

  // 6. Start game loop
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

// ============================================================
// THREE.JS OVERLAY SETUP
// ============================================================

function initThreeJS() {
  const canvas = document.getElementById("threeCanvas");
  threeRenderer = new THREE.WebGLRenderer({
    canvas: canvas,
    alpha: true,
    antialias: true,
  });
  threeRenderer.setSize(window.innerWidth, window.innerHeight);
  threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  threeRenderer.autoClear = false;

  threeScene = new THREE.Scene();
  threeCamera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    100000
  );

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  threeScene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
  dirLight.position.set(100, 200, 100);
  threeScene.add(dirLight);

  // Handle resize
  window.addEventListener("resize", () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    threeRenderer.setSize(w, h);
    threeCamera.aspect = w / h;
    threeCamera.updateProjectionMatrix();
  });
}

// ============================================================
// GAME LOOP
// ============================================================

function gameLoop(now) {
  requestAnimationFrame(gameLoop);

  const dt = Math.min((now - lastTime) / 1000, 0.1); // cap delta at 100ms
  lastTime = now;

  // 1. Process input
  const rawInput = inputManager.getInputs();

  // Handle view toggle
  if (rawInput.viewToggle) {
    cameraManager.toggleView();
    const mode = cameraManager.getCurrentMode();
    cesiumViewer.scene.screenSpaceCameraController.enableInputs = (mode === 'FREE');
    hud.setActiveView(mode);
    hud.showKillFeed(`Camera: ${cameraManager.getModeLabel()}`, 1500);
  }

  // Build flight inputs
  const flightInputs = {
    throttle: rawInput.throttleUp ? 1 : rawInput.throttleDown ? -1 : 0,
    pitch: rawInput.pitchUp ? 1 : rawInput.pitchDown ? -1 : 0,
    roll: rawInput.rollRight ? 1 : rawInput.rollLeft ? -1 : 0,
    yaw: rawInput.yawRight ? 1 : rawInput.yawLeft ? -1 : 0,
  };

  // Consume toggles
  inputManager.consumeToggles();

  // 2. Update flight physics
  flightEngine.update(dt, flightInputs);
  const state = flightEngine.getState();

  // 3. Position local aircraft in Three.js (using scratch variables)
  const cameraCartesian = cesiumViewer.camera.positionWC;
  const transform = Cesium.Transforms.eastNorthUpToFixedFrame(cameraCartesian, undefined, _scratch.transform);
  const invTransform = Cesium.Matrix4.inverse(transform, _scratch.invTransform);

  // Local player aircraft
  const aircraftCartesian = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt, undefined, _scratch.cartesian);
  const enuPos = Cesium.Matrix4.multiplyByPoint(invTransform, aircraftCartesian, _scratch.enuPos);

  // Map ENU to Three.js: X=East, Y=Up, Z=-North
  aircraft.getMesh().position.set(enuPos.x, enuPos.z, -enuPos.y);
  aircraft.getMesh().rotation.set(0, 0, 0);
  aircraft.getMesh().rotation.order = 'YXZ';
  aircraft.getMesh().rotation.y = -Cesium.Math.toRadians(state.heading);
  aircraft.getMesh().rotation.x = Cesium.Math.toRadians(state.pitch);
  aircraft.getMesh().rotation.z = -Cesium.Math.toRadians(state.roll);

  // Afterburner based on throttle
  aircraft.setThrottle(state.throttle / 100);

  // Fire projectiles (rate limited)
  if (rawInput.fire && now - lastFireTime > FIRE_RATE_MS) {
    aircraft.fire();
    if (mp) mp.sendFire(state);
    lastFireTime = now;
  }
  aircraft.updateProjectiles(dt);

  // 4. Send state to multiplayer server (throttled internally to 10 Hz)
  if (mp) mp.sendState(state);

  // 5. Update other players' aircraft positions
  updateOtherPlayers(invTransform);

  // 6. Update camera
  cameraManager.update(state, dt);

  // 7. Sync Three.js camera with Cesium camera
  syncThreeCamera();

  // 8. Render Three.js overlay
  threeRenderer.clear();
  threeRenderer.render(threeScene, threeCamera);

  // 9. Update HUD
  const myKills = mp ? (mp.getPlayers()[mp.getPlayerId()]?.kills || 0) : 0;
  const myDeaths = mp ? (mp.getPlayers()[mp.getPlayerId()]?.deaths || 0) : 0;
  hud.update({
    speed: Math.round(state.speed),
    altitude: Math.round(state.alt * 3.281),       // meters → feet
    throttle: state.throttle / 100,                  // 0-100 → 0-1
    verticalSpeed: Math.round(state.verticalSpeed * 196.85), // m/s → fpm
    hp: 100,
    kills: myKills,
    deaths: myDeaths,
  });
  if (mp) hud.setOnlinePlayers(mp.getPlayerCount());

  // 10. Update minimaps (throttled to ~5 Hz)
  if (minimap && now - lastMinimapTime > MINIMAP_INTERVAL_MS) {
    minimap.update(state);
    if (mp) minimap.updateOtherPlayers(mp.getPlayers(), mp.getPlayerId());
    lastMinimapTime = now;
  }
}

// ============================================================
// MULTIPLAYER
// ============================================================

function initMultiplayer() {
  mp.onConnect((playerId) => {
    console.log('[SKYWAR] Connected as', playerId);
  });

  mp.onPlayers((players) => {
    const myId = mp.getPlayerId();

    // Spawn/update other players
    for (const [pid, pState] of Object.entries(players)) {
      if (pid === myId) continue;
      if (!otherPlayers[pid]) {
        // Spawn a new aircraft for this player
        otherPlayers[pid] = {
          aircraft: new Aircraft(threeScene),
          lastState: pState,
        };
      }
      otherPlayers[pid].lastState = pState;
    }

    // Remove players that have left
    for (const pid of Object.keys(otherPlayers)) {
      if (!players[pid]) {
        otherPlayers[pid].aircraft.dispose();
        delete otherPlayers[pid];
      }
    }
  });

  mp.onKill((kill) => {
    const attackerName = kill.attacker;
    const victimName = kill.victim;
    hud.showKillFeed(`${attackerName} destroyed ${victimName}`);
  });

  mp.onLeaderboard((entries) => {
    hud.setLeaderboard(entries);
  });

  // Request leaderboard every 5 seconds
  setInterval(() => {
    if (mp.isConnected()) mp.requestLeaderboard();
  }, 5000);
}

/**
 * Position other players' aircraft in Three.js relative to camera.
 * @param {Cesium.Matrix4} invTransform — inverse ENU transform at camera
 */
function updateOtherPlayers(invTransform) {
  const tempCartesian = new Cesium.Cartesian3();
  const tempENU = new Cesium.Cartesian3();

  for (const [pid, entry] of Object.entries(otherPlayers)) {
    const s = entry.lastState;
    const pos = Cesium.Cartesian3.fromDegrees(s.lon, s.lat, s.alt, undefined, tempCartesian);
    const enu = Cesium.Matrix4.multiplyByPoint(invTransform, pos, tempENU);

    const mesh = entry.aircraft.getMesh();
    mesh.position.set(enu.x, enu.z, -enu.y);
    mesh.rotation.set(0, 0, 0);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = -Cesium.Math.toRadians(s.heading);
    mesh.rotation.x = Cesium.Math.toRadians(s.pitch);
    mesh.rotation.z = -Cesium.Math.toRadians(s.roll);

    entry.aircraft.setThrottle((s.throttle || 0) / 100);
  }
}

// ============================================================
// SYNC THREE.JS CAMERA WITH CESIUM
// ============================================================

function syncThreeCamera() {
  const cesiumCamera = cesiumViewer.camera;

  // Three.js camera at origin (aircraft positions are relative to camera)
  threeCamera.position.set(0, 0, 0);

  // Reuse the ENU transform already computed in gameLoop
  const cameraPos = cesiumCamera.positionWC;
  const transform = Cesium.Transforms.eastNorthUpToFixedFrame(cameraPos, undefined, _scratch.transform);
  const invTransform = Cesium.Matrix4.inverse(transform, _scratch.invTransform);

  // Get camera direction and up in ENU (reuse scratch)
  const dirENU = Cesium.Matrix4.multiplyByPointAsVector(invTransform, cesiumCamera.directionWC, _scratch.dirENU);
  const upENU = Cesium.Matrix4.multiplyByPointAsVector(invTransform, cesiumCamera.upWC, _scratch.upENU);

  // Map ENU to Three.js (reuse vectors)
  _threeDir.set(dirENU.x, dirENU.z, -dirENU.y);
  _threeUp.set(upENU.x, upENU.z, -upENU.y);

  _threeTarget.addVectors(threeCamera.position, _threeDir);
  threeCamera.up.copy(_threeUp);
  threeCamera.lookAt(_threeTarget);

  // Match FOV
  threeCamera.fov = Cesium.Math.toDegrees(cesiumCamera.frustum.fovy);
  threeCamera.updateProjectionMatrix();
}

// ============================================================
// LOADING SCREEN
// ============================================================

function updateLoading(text) {
  const el = document.querySelector("#loading-screen .loading-text");
  if (el) el.textContent = text;
}

// ============================================================
// SPAWN MENU
// ============================================================

function initSpawnMenu() {
  const grid = document.getElementById('location-grid');
  let selectedLocation = 'seoul';

  // Populate location buttons
  for (const [key, loc] of Object.entries(LOCATIONS)) {
    const btn = document.createElement('button');
    btn.className = 'location-btn' + (key === selectedLocation ? ' selected' : '');
    btn.dataset.key = key;
    btn.innerHTML = `
      <div class="loc-name">${loc.name}</div>
      <div class="loc-desc">${loc.desc}</div>
    `;
    btn.addEventListener('click', () => {
      grid.querySelectorAll('.location-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedLocation = key;
    });
    grid.appendChild(btn);
  }

  // Aircraft buttons
  document.querySelectorAll('.aircraft-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.aircraft-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      AIRCRAFT_TYPE = btn.dataset.type;
    });
  });

  // Launch button
  document.getElementById('spawn-go-btn').addEventListener('click', () => {
    SPAWN = LOCATIONS[selectedLocation];

    // Hide spawn screen, show loading
    const spawnScreen = document.getElementById('spawn-screen');
    spawnScreen.classList.add('hidden');
    setTimeout(() => spawnScreen.remove(), 600);

    const loadingScreen = document.getElementById('loading-screen');
    loadingScreen.style.display = '';

    init().catch((err) => {
      console.error("SKYWAR init failed:", err);
      updateLoading("ERROR: " + err.message);
    });
  });
}

// ============================================================
// START
// ============================================================

initSpawnMenu();
