/**
 * CameraManager — Multi-angle camera system for CesiumJS + Three.js flight simulator.
 *
 * Modes (cycle with V key):
 *   CHASE_CLOSE – 3rd-person close behind
 *   CHASE_FAR   – 3rd-person far behind (good for airship)
 *   COCKPIT     – 1st-person looking forward
 *   SIDE_LEFT   – Left side view
 *   SIDE_RIGHT  – Right side view
 *   TOP_DOWN    – Bird's eye view from above
 *   ORBIT       – Slowly orbiting around aircraft
 *   FREE        – Cesium's mouse-driven camera
 */

const CameraMode = {
  CHASE_CLOSE: 'CHASE_CLOSE',
  CHASE_FAR: 'CHASE_FAR',
  COCKPIT: 'COCKPIT',
  SIDE_LEFT: 'SIDE_LEFT',
  SIDE_RIGHT: 'SIDE_RIGHT',
  TOP_DOWN: 'TOP_DOWN',
  ORBIT: 'ORBIT',
  FREE: 'FREE',
};

const MODE_ORDER = [
  CameraMode.CHASE_CLOSE,
  CameraMode.CHASE_FAR,
  CameraMode.COCKPIT,
  CameraMode.SIDE_LEFT,
  CameraMode.SIDE_RIGHT,
  CameraMode.TOP_DOWN,
  CameraMode.ORBIT,
  CameraMode.FREE,
];

const MODE_LABELS = {
  [CameraMode.CHASE_CLOSE]: 'CHASE',
  [CameraMode.CHASE_FAR]: 'CHASE FAR',
  [CameraMode.COCKPIT]: 'COCKPIT',
  [CameraMode.SIDE_LEFT]: 'LEFT VIEW',
  [CameraMode.SIDE_RIGHT]: 'RIGHT VIEW',
  [CameraMode.TOP_DOWN]: 'TOP DOWN',
  [CameraMode.ORBIT]: 'ORBIT',
  [CameraMode.FREE]: 'FREE CAM',
};

const LERP_FACTOR = 0.08;

// Size presets per aircraft type
const SIZE_PRESETS = {
  jet: {
    chaseClose: { behind: 40, above: 12 },
    chaseFar: { behind: 100, above: 35 },
    side: 50,
    top: 80,
    orbit: 70,
  },
  airship: {
    chaseClose: { behind: 120, above: 40 },
    chaseFar: { behind: 250, above: 80 },
    side: 150,
    top: 200,
    orbit: 180,
  },
};

export class CameraManager {
  /**
   * @param {Cesium.Viewer} cesiumViewer
   * @param {string} [aircraftType='jet'] — 'jet' or 'airship'
   */
  constructor(cesiumViewer, aircraftType = 'jet') {
    this._viewer = cesiumViewer;
    this._mode = CameraMode.CHASE_CLOSE;
    this._modeIndex = 0;
    this._sizes = SIZE_PRESETS[aircraftType] || SIZE_PRESETS.jet;

    // User-adjustable zoom multiplier (mouse wheel / Q/E keys)
    this._zoom = 1.0;        // 1.0 = default distance
    this._zoomMin = 0.3;
    this._zoomMax = 4.0;

    // Smoothed chase-camera state
    this._smoothCamPos = null;
    this._smoothTarget = null;

    // Orbit state
    this._orbitAngle = 0;

    // Mouse wheel zoom
    this._onWheel = (e) => {
      if (this._mode === 'FREE') return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.1 : -0.1;
      this._zoom = Math.max(this._zoomMin, Math.min(this._zoomMax, this._zoom + delta));
    };
    document.addEventListener('wheel', this._onWheel, { passive: false });
  }

  /** Cycle through all camera modes */
  toggleView() {
    this._modeIndex = (this._modeIndex + 1) % MODE_ORDER.length;
    this._mode = MODE_ORDER[this._modeIndex];

    // Reset smoothing when entering a chase mode
    if (this._mode === CameraMode.CHASE_CLOSE || this._mode === CameraMode.CHASE_FAR) {
      this._smoothCamPos = null;
      this._smoothTarget = null;
    }
  }

  /** @returns {string} Current mode key */
  getCurrentMode() {
    return this._mode;
  }

  /** @returns {string} Human-readable mode label */
  getModeLabel() {
    return MODE_LABELS[this._mode] || this._mode;
  }

  /** Set camera mode directly by key */
  setMode(modeKey) {
    const idx = MODE_ORDER.indexOf(modeKey);
    if (idx === -1) return;
    this._modeIndex = idx;
    this._mode = MODE_ORDER[idx];
    if (this._mode === CameraMode.CHASE_CLOSE || this._mode === CameraMode.CHASE_FAR) {
      this._smoothCamPos = null;
      this._smoothTarget = null;
    }
  }

  /**
   * Update the camera for the current frame.
   * @param {Object} state — { lat, lon, alt, heading, pitch, roll }
   * @param {number} [dt] — delta time (used for orbit rotation)
   */
  update(state, dt = 0.016) {
    switch (this._mode) {
      case CameraMode.CHASE_CLOSE:
        this._updateChase(state, this._sizes.chaseClose.behind * this._zoom, this._sizes.chaseClose.above * this._zoom);
        break;
      case CameraMode.CHASE_FAR:
        this._updateChase(state, this._sizes.chaseFar.behind * this._zoom, this._sizes.chaseFar.above * this._zoom);
        break;
      case CameraMode.COCKPIT:
        this._updateCockpit(state);
        break;
      case CameraMode.SIDE_LEFT:
        this._updateSide(state, -1);
        break;
      case CameraMode.SIDE_RIGHT:
        this._updateSide(state, 1);
        break;
      case CameraMode.TOP_DOWN:
        this._updateTopDown(state);
        break;
      case CameraMode.ORBIT:
        this._updateOrbit(state, dt);
        break;
      case CameraMode.FREE:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  COCKPIT                                                            */
  /* ------------------------------------------------------------------ */

  _updateCockpit(state) {
    this._viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt),
      orientation: {
        heading: Cesium.Math.toRadians(state.heading),
        pitch: Cesium.Math.toRadians(state.pitch),
        roll: Cesium.Math.toRadians(state.roll),
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /*  CHASE (close & far)                                                */
  /* ------------------------------------------------------------------ */

  _updateChase(state, distBehind, distAbove) {
    const aircraftPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(aircraftPos);
    const hdgRad = Cesium.Math.toRadians(state.heading);

    const behindEast = -Math.sin(hdgRad) * distBehind;
    const behindNorth = -Math.cos(hdgRad) * distBehind;

    const offsetENU = new Cesium.Cartesian3(behindEast, behindNorth, distAbove);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const desiredPos = Cesium.Cartesian3.add(aircraftPos, offsetWorld, new Cesium.Cartesian3());

    if (!this._smoothCamPos) {
      this._smoothCamPos = Cesium.Cartesian3.clone(desiredPos);
      this._smoothTarget = Cesium.Cartesian3.clone(aircraftPos);
    } else {
      Cesium.Cartesian3.lerp(this._smoothCamPos, desiredPos, LERP_FACTOR, this._smoothCamPos);
      Cesium.Cartesian3.lerp(this._smoothTarget, aircraftPos, LERP_FACTOR, this._smoothTarget);
    }

    const direction = Cesium.Cartesian3.subtract(this._smoothTarget, this._smoothCamPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(this._smoothCamPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: this._smoothCamPos,
      orientation: { direction, up },
    });
  }

  /* ------------------------------------------------------------------ */
  /*  SIDE VIEW (left=-1, right=+1)                                      */
  /* ------------------------------------------------------------------ */

  _updateSide(state, side) {
    const dist = this._sizes.side * this._zoom;
    const aircraftPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(aircraftPos);
    const hdgRad = Cesium.Math.toRadians(state.heading);

    // Side = perpendicular to heading in the ENU plane
    // Right of heading: east=cos(hdg), north=-sin(hdg)
    const sideEast = side * Math.cos(hdgRad) * dist;
    const sideNorth = side * -Math.sin(hdgRad) * dist;

    const offsetENU = new Cesium.Cartesian3(sideEast, sideNorth, dist * 0.15);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const camPos = Cesium.Cartesian3.add(aircraftPos, offsetWorld, new Cesium.Cartesian3());

    const direction = Cesium.Cartesian3.subtract(aircraftPos, camPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(camPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: camPos,
      orientation: { direction, up },
    });
  }

  /* ------------------------------------------------------------------ */
  /*  TOP DOWN                                                           */
  /* ------------------------------------------------------------------ */

  _updateTopDown(state) {
    const dist = this._sizes.top * this._zoom;
    this._viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt + dist),
      orientation: {
        heading: Cesium.Math.toRadians(state.heading),
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /*  ORBIT                                                              */
  /* ------------------------------------------------------------------ */

  _updateOrbit(state, dt) {
    this._orbitAngle += dt * 0.3; // ~0.3 rad/s orbit speed
    const dist = this._sizes.orbit * this._zoom;

    const aircraftPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(aircraftPos);

    const orbitEast = Math.cos(this._orbitAngle) * dist;
    const orbitNorth = Math.sin(this._orbitAngle) * dist;
    const orbitUp = dist * 0.35;

    const offsetENU = new Cesium.Cartesian3(orbitEast, orbitNorth, orbitUp);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const camPos = Cesium.Cartesian3.add(aircraftPos, offsetWorld, new Cesium.Cartesian3());

    const direction = Cesium.Cartesian3.subtract(aircraftPos, camPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(camPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: camPos,
      orientation: { direction, up },
    });
  }
}
