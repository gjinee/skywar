// ============================================================
// CITYRIDE - Main Entry Point
// CesiumJS + Three.js Hybrid Driving Simulator
// ============================================================

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.js';
import { CarPhysicsEngine } from './car-physics.js';
import { Car } from './car.js';
import { InputManager } from './input.js';
import { CameraManager } from './camera.js';
import { HUD } from './hud.js';
import { MultiplayerClient } from './multiplayer.js';
import { MinimapSystem } from './minimap.js';
import { RoadNetwork } from './roads.js';

// --- Cesium Ion Token (from WORLDVIEW project) ---
Cesium.Ion.defaultAccessToken =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiI3OWM1NTM2MC0xYWNhLTQ1ODktODNkZi0yY2JjYmNkZmM4ZGMiLCJpZCI6Mzk5NTY4LCJpYXQiOjE3NzI4NDk3ODl9.6UPVmkl95a8c8NfHTAbLreveci7-ax0NftY9LyZXTmo";

// --- Spawn Locations (city streets) ---
const LOCATIONS = {
  seoul:     { name: 'Seoul',         lat: 37.5045, lon: 127.0245, alt: 0, heading: 45,  desc: 'Teheran-ro, Gangnam' },
  london:    { name: 'London',        lat: 51.5007, lon: -0.1246,  alt: 0, heading: 340, desc: 'Westminster Bridge' },
  newyork:   { name: 'New York',      lat: 40.7484, lon: -73.9857, alt: 0, heading: 210, desc: '5th Avenue' },
  paris:     { name: 'Paris',         lat: 48.8738, lon: 2.2950,   alt: 0, heading: 140, desc: 'Avenue Kléber' },
  sydney:    { name: 'Sydney',        lat: -33.8660, lon: 151.2094, alt: 0, heading: 350, desc: 'George Street' },
  tokyo:     { name: 'Tokyo',         lat: 35.6595, lon: 139.7005, alt: 0, heading: 270, desc: 'Shibuya Crossing' },
  dubai:     { name: 'Dubai',         lat: 25.2048, lon: 55.2708,  alt: 0, heading: 200, desc: 'Sheikh Zayed Rd' },
  rome:      { name: 'Rome',          lat: 41.8931, lon: 12.4831,  alt: 0, heading: 120, desc: 'Via dei Fori Imperiali' },
  sanfran:   { name: 'San Francisco', lat: 37.7850, lon: -122.4064, alt: 0, heading: 210, desc: 'Market Street' },
  rio:       { name: 'Rio de Janeiro',lat: -22.9711, lon: -43.1823, alt: 0, heading: 45,  desc: 'Av. Atlântica' },
};

// Default spawn
let SPAWN = LOCATIONS.seoul;

// --- WebSocket server ---
const WS_URL = `ws://${location.hostname || 'localhost'}:8765`;

// --- State ---
let cesiumViewer = null;
let threeRenderer = null;
let threeScene = null;
let threeCamera = null;
let carEngine = null;
let car = null;
let inputManager = null;
let cameraManager = null;
let hud = null;
let mp = null;
let minimap = null;
let lastTime = 0;
let googleTileset = null;
let lastMinimapTime = 0;
let lastTerrainSampleTime = 0;
const MINIMAP_INTERVAL_MS = 200;
const TERRAIN_SAMPLE_MS = 100;
let roadNetwork = null;
let roadsFetching = false;
let lastRoadCheck = 0;
const ROAD_CHECK_MS = 2000;

// Other players: { playerId: { car: Car, lastState: {...} } }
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

  cesiumViewer.cesiumWidget.creditContainer.style.display = "none";
  cesiumViewer.scene.globe.depthTestAgainstTerrain = true;
  cesiumViewer.scene.globe.maximumScreenSpaceError = 1.5;
  cesiumViewer.scene.globe.tileCacheSize = 1000;
  cesiumViewer.scene.fog.enabled = true;
  cesiumViewer.scene.fog.density = 0.00015;

  updateLoading("LOADING PHOTOREALISTIC 3D TILES...");

  // 2. Add Google Photorealistic 3D Tiles
  try {
    googleTileset = await Cesium.Cesium3DTileset.fromIonAssetId(2275207, {
      maximumScreenSpaceError: 4,
      maximumMemoryUsage: 1024,
      preloadWhenHidden: true,
      preferLeaves: true,
      skipLevelOfDetail: true,
      immediatelyLoadDesiredLevelOfDetail: true,
    });
    cesiumViewer.scene.primitives.add(googleTileset);
  } catch (e) {
    console.warn("Google 3D Tiles failed to load, using terrain only:", e);
  }

  updateLoading("INITIALIZING THREE.JS OVERLAY...");

  // 3. Setup Three.js overlay
  initThreeJS();

  updateLoading("SPAWNING VEHICLE...");

  // 4. Get initial terrain height
  const initialHeight = await getTerrainHeightAsync(SPAWN.lat, SPAWN.lon);

  // 5. Init game systems
  carEngine = new CarPhysicsEngine(SPAWN.lat, SPAWN.lon, SPAWN.heading || 0);
  carEngine.setTerrainHeight(initialHeight);
  car = new Car(threeScene);
  inputManager = new InputManager();
  cameraManager = new CameraManager(cesiumViewer, 'car');
  hud = new HUD();
  hud.setLocation(SPAWN.name.toUpperCase());

  // View selector
  hud._onViewSelect = (modeKey) => {
    cameraManager.setMode(modeKey);
    const mode = cameraManager.getCurrentMode();
    cesiumViewer.scene.screenSpaceCameraController.enableInputs = (mode === 'FREE');
  };

  // 6. Load road network
  updateLoading("LOADING ROAD NETWORK...");
  roadNetwork = new RoadNetwork();
  try {
    await roadNetwork.fetchRoads(SPAWN.lat, SPAWN.lon, 2000);
    console.log('[CITYRIDE] Road network loaded');
    // Snap initial position to nearest road
    const snap = roadNetwork.snapToRoad(SPAWN.lat, SPAWN.lon);
    if (snap && snap.distance < 50) {
      carEngine.setPosition(snap.lat, snap.lon);
      carEngine.heading = snap.heading;
      console.log('[CITYRIDE] Snapped to road, dist:', snap.distance.toFixed(1), 'm');
    }
  } catch (e) {
    console.warn('[CITYRIDE] Road fetch failed, driving unconstrained:', e);
    hud.showNotify('Road data unavailable', 3000);
  }

  // 7. Connect multiplayer
  updateLoading("CONNECTING TO SERVER...");
  mp = new MultiplayerClient(WS_URL);
  initMultiplayer();

  // 7. Init dual minimaps
  updateLoading("INITIALIZING MINIMAPS...");
  minimap = new MinimapSystem(cesiumViewer);

  // 8. Set initial camera
  cesiumViewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(SPAWN.lon, SPAWN.lat, initialHeight + 10),
    orientation: {
      heading: Cesium.Math.toRadians(SPAWN.heading || 0),
      pitch: Cesium.Math.toRadians(-15),
      roll: 0,
    },
  });

  cesiumViewer.scene.screenSpaceCameraController.enableInputs = false;

  updateLoading(`SYSTEMS ONLINE — ${SPAWN.name.toUpperCase()} — ${mp.isConnected() ? "MULTIPLAYER" : "OFFLINE"}`);

  setTimeout(() => {
    const loadingEl = document.getElementById("loading-screen");
    if (loadingEl) {
      loadingEl.classList.add("hidden");
      setTimeout(() => loadingEl.remove(), 1000);
    }
  }, 500);

  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

// ============================================================
// TERRAIN HEIGHT HELPERS
// ============================================================

async function getTerrainHeightAsync(lat, lon) {
  try {
    const terrainProvider = await Cesium.CesiumTerrainProvider.fromIonAssetId(1);
    const positions = [Cesium.Cartographic.fromDegrees(lon, lat)];
    const updated = await Cesium.sampleTerrainMostDetailed(terrainProvider, positions);
    return updated[0].height || 0;
  } catch (e) {
    console.warn('Terrain sampling failed, using 0:', e);
    return 0;
  }
}

function getTerrainHeight(lat, lon) {
  const carto = Cesium.Cartographic.fromDegrees(lon, lat);
  return cesiumViewer.scene.globe.getHeight(carto) || 0;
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

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  threeScene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
  dirLight.position.set(100, 200, 100);
  threeScene.add(dirLight);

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

  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  // 1. Process input
  const rawInput = inputManager.getInputs();

  // Handle view toggle
  if (rawInput.viewToggle) {
    cameraManager.toggleView();
    const mode = cameraManager.getCurrentMode();
    cesiumViewer.scene.screenSpaceCameraController.enableInputs = (mode === 'FREE');
    hud.setActiveView(mode);
    hud.showNotify(`Camera: ${cameraManager.getModeLabel()}`, 1500);
  }

  // Consume toggles
  inputManager.consumeToggles();

  // 2. Sample terrain height (throttled)
  if (now - lastTerrainSampleTime > TERRAIN_SAMPLE_MS) {
    const currentState = carEngine.getState();
    const h = getTerrainHeight(currentState.lat, currentState.lon);
    if (h !== undefined && h !== null) {
      carEngine.setTerrainHeight(h);
    }
    lastTerrainSampleTime = now;
  }

  // 3. Update car physics
  const carInputs = {
    gas: rawInput.gas,
    brake: rawInput.brake,
    steerLeft: rawInput.steerLeft,
    steerRight: rawInput.steerRight,
    handbrake: rawInput.handbrake,
  };
  carEngine.update(dt, carInputs);

  // --- Road Constraint ---
  if (roadNetwork && roadNetwork.isLoaded()) {
    const snap = roadNetwork.snapToRoad(carEngine.lat, carEngine.lon);
    if (snap && snap.distance < 30) {
      // Snap position to road
      carEngine.setPosition(snap.lat, snap.lon);

      // Blend heading toward road heading (soft constraint)
      const roadHeading = snap.heading;
      let headingDiff = roadHeading - carEngine.heading;
      // Normalize to [-PI, PI]
      if (headingDiff > Math.PI) headingDiff -= 2 * Math.PI;
      if (headingDiff < -Math.PI) headingDiff += 2 * Math.PI;

      // Roads are bidirectional: flip if heading ~180° off
      if (Math.abs(headingDiff) > Math.PI / 2) {
        headingDiff += (headingDiff > 0) ? -Math.PI : Math.PI;
      }

      // Stronger blend at speed, weaker when slow (allow turning at intersections)
      const speedFactor = Math.min(Math.abs(carEngine.speed) / 15, 1);
      const blendStrength = 0.15 * speedFactor;
      carEngine.heading += headingDiff * blendStrength;
    }
  }

  const state = carEngine.getState();

  // 4. Position local car in Three.js (using scratch variables)
  const cameraCartesian = cesiumViewer.camera.positionWC;
  const transform = Cesium.Transforms.eastNorthUpToFixedFrame(cameraCartesian, undefined, _scratch.transform);
  const invTransform = Cesium.Matrix4.inverse(transform, _scratch.invTransform);

  const carCartesian = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt, undefined, _scratch.cartesian);
  const enuPos = Cesium.Matrix4.multiplyByPoint(invTransform, carCartesian, _scratch.enuPos);

  // Map ENU to Three.js: X=East, Y=Up, Z=-North
  car.getMesh().position.set(enuPos.x, enuPos.z, -enuPos.y);
  car.getMesh().rotation.set(0, 0, 0);
  car.getMesh().rotation.order = 'YXZ';
  car.getMesh().rotation.y = -Cesium.Math.toRadians(state.heading);
  car.getMesh().rotation.x = Cesium.Math.toRadians(state.pitch);
  car.getMesh().rotation.z = -Cesium.Math.toRadians(state.roll);

  // Update car visuals
  car.setWheelSpin(state.speedMps, dt);
  car.setSteering(state.steerAngle);
  car.setBrakeLights(rawInput.brake || rawInput.handbrake);

  // 5. Send state to multiplayer server
  if (mp) mp.sendState(state);

  // 6. Update other players
  updateOtherPlayers(invTransform);

  // 7. Update camera
  cameraManager.update(state, dt);

  // 8. Sync Three.js camera with Cesium camera
  syncThreeCamera();

  // 9. Render Three.js overlay
  threeRenderer.clear();
  threeRenderer.render(threeScene, threeCamera);

  // 10. Update HUD
  hud.update({
    speed: state.speed,
    gear: state.gear,
    throttle: state.throttle / 100,
    rpm: state.rpm,
  });
  if (mp) hud.setOnlinePlayers(mp.getPlayerCount());

  // 11. Update minimaps (throttled)
  if (minimap && now - lastMinimapTime > MINIMAP_INTERVAL_MS) {
    minimap.update(state);
    if (mp) minimap.updateOtherPlayers(mp.getPlayers(), mp.getPlayerId());
    lastMinimapTime = now;
  }

  // 12. Road data refetch check (throttled)
  if (roadNetwork && roadNetwork.isLoaded() && !roadsFetching && now - lastRoadCheck > ROAD_CHECK_MS) {
    lastRoadCheck = now;
    if (roadNetwork.needsRefetch(carEngine.lat, carEngine.lon)) {
      roadsFetching = true;
      roadNetwork.fetchRoads(carEngine.lat, carEngine.lon, 2000)
        .then(() => { roadsFetching = false; })
        .catch((e) => {
          console.warn('[CITYRIDE] Road refetch failed:', e);
          roadsFetching = false;
        });
    }
  }
}

// ============================================================
// MULTIPLAYER
// ============================================================

function initMultiplayer() {
  mp.onConnect((playerId) => {
    console.log('[CITYRIDE] Connected as', playerId);
  });

  mp.onPlayers((players) => {
    const myId = mp.getPlayerId();

    for (const [pid, pState] of Object.entries(players)) {
      if (pid === myId) continue;
      if (!otherPlayers[pid]) {
        otherPlayers[pid] = {
          car: new Car(threeScene),
          lastState: pState,
        };
      }
      otherPlayers[pid].lastState = pState;
    }

    for (const pid of Object.keys(otherPlayers)) {
      if (!players[pid]) {
        otherPlayers[pid].car.dispose();
        delete otherPlayers[pid];
      }
    }
  });
}

function updateOtherPlayers(invTransform) {
  const tempCartesian = new Cesium.Cartesian3();
  const tempENU = new Cesium.Cartesian3();

  for (const [pid, entry] of Object.entries(otherPlayers)) {
    const s = entry.lastState;
    const pos = Cesium.Cartesian3.fromDegrees(s.lon, s.lat, s.alt, undefined, tempCartesian);
    const enu = Cesium.Matrix4.multiplyByPoint(invTransform, pos, tempENU);

    const mesh = entry.car.getMesh();
    mesh.position.set(enu.x, enu.z, -enu.y);
    mesh.rotation.set(0, 0, 0);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = -Cesium.Math.toRadians(s.heading);
    mesh.rotation.x = Cesium.Math.toRadians(s.pitch);
    mesh.rotation.z = -Cesium.Math.toRadians(s.roll);

    entry.car.setThrottle((s.throttle || 0) / 100);
  }
}

// ============================================================
// SYNC THREE.JS CAMERA WITH CESIUM
// ============================================================

function syncThreeCamera() {
  const cesiumCamera = cesiumViewer.camera;
  threeCamera.position.set(0, 0, 0);

  const cameraPos = cesiumCamera.positionWC;
  const transform = Cesium.Transforms.eastNorthUpToFixedFrame(cameraPos, undefined, _scratch.transform);
  const invTransform = Cesium.Matrix4.inverse(transform, _scratch.invTransform);

  const dirENU = Cesium.Matrix4.multiplyByPointAsVector(invTransform, cesiumCamera.directionWC, _scratch.dirENU);
  const upENU = Cesium.Matrix4.multiplyByPointAsVector(invTransform, cesiumCamera.upWC, _scratch.upENU);

  _threeDir.set(dirENU.x, dirENU.z, -dirENU.y);
  _threeUp.set(upENU.x, upENU.z, -upENU.y);

  _threeTarget.addVectors(threeCamera.position, _threeDir);
  threeCamera.up.copy(_threeUp);
  threeCamera.lookAt(_threeTarget);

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

  document.getElementById('spawn-go-btn').addEventListener('click', () => {
    SPAWN = LOCATIONS[selectedLocation];

    const spawnScreen = document.getElementById('spawn-screen');
    spawnScreen.classList.add('hidden');
    setTimeout(() => spawnScreen.remove(), 600);

    const loadingScreen = document.getElementById('loading-screen');
    loadingScreen.style.display = '';

    init().catch((err) => {
      console.error("CITYRIDE init failed:", err);
      updateLoading("ERROR: " + err.message);
    });
  });
}

// ============================================================
// START
// ============================================================

initSpawnMenu();
