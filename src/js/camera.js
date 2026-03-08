/**
 * CameraManager — Multi-angle camera system for CesiumJS + Three.js driving simulator.
 *
 * Modes (cycle with V key):
 *   CHASE_CLOSE – 3rd-person close behind
 *   CHASE_FAR   – 3rd-person far behind
 *   COCKPIT     – 1st-person driver view
 *   SIDE_LEFT   – Left side view
 *   SIDE_RIGHT  – Right side view
 *   TOP_DOWN    – Bird's eye view from above
 *   ORBIT       – Slowly orbiting around car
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

const LERP_FACTOR = 0.12;

const SIZE_PRESETS = {
  car: {
    chaseClose: { behind: 8, above: 3 },
    chaseFar: { behind: 20, above: 8 },
    side: 12,
    top: 30,
    orbit: 15,
  },
};

export class CameraManager {
  constructor(cesiumViewer, vehicleType = 'car') {
    this._viewer = cesiumViewer;
    this._mode = CameraMode.CHASE_CLOSE;
    this._modeIndex = 0;
    this._sizes = SIZE_PRESETS[vehicleType] || SIZE_PRESETS.car;

    this._zoom = 1.0;
    this._zoomMin = 0.3;
    this._zoomMax = 4.0;

    this._smoothCamPos = null;
    this._smoothTarget = null;

    this._orbitAngle = 0;

    this._onWheel = (e) => {
      if (this._mode === 'FREE') return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.1 : -0.1;
      this._zoom = Math.max(this._zoomMin, Math.min(this._zoomMax, this._zoom + delta));
    };
    document.addEventListener('wheel', this._onWheel, { passive: false });
  }

  toggleView() {
    this._modeIndex = (this._modeIndex + 1) % MODE_ORDER.length;
    this._mode = MODE_ORDER[this._modeIndex];
    if (this._mode === CameraMode.CHASE_CLOSE || this._mode === CameraMode.CHASE_FAR) {
      this._smoothCamPos = null;
      this._smoothTarget = null;
    }
  }

  getCurrentMode() { return this._mode; }
  getModeLabel() { return MODE_LABELS[this._mode] || this._mode; }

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

  _updateCockpit(state) {
    this._viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt + 1.2),
      orientation: {
        heading: Cesium.Math.toRadians(state.heading),
        pitch: Cesium.Math.toRadians(-5),
        roll: 0,
      },
    });
  }

  _updateChase(state, distBehind, distAbove) {
    const carPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(carPos);
    const hdgRad = Cesium.Math.toRadians(state.heading);

    const behindEast = -Math.sin(hdgRad) * distBehind;
    const behindNorth = -Math.cos(hdgRad) * distBehind;

    const offsetENU = new Cesium.Cartesian3(behindEast, behindNorth, distAbove);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const desiredPos = Cesium.Cartesian3.add(carPos, offsetWorld, new Cesium.Cartesian3());

    if (!this._smoothCamPos) {
      this._smoothCamPos = Cesium.Cartesian3.clone(desiredPos);
      this._smoothTarget = Cesium.Cartesian3.clone(carPos);
    } else {
      Cesium.Cartesian3.lerp(this._smoothCamPos, desiredPos, LERP_FACTOR, this._smoothCamPos);
      Cesium.Cartesian3.lerp(this._smoothTarget, carPos, LERP_FACTOR, this._smoothTarget);
    }

    const direction = Cesium.Cartesian3.subtract(this._smoothTarget, this._smoothCamPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(this._smoothCamPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: this._smoothCamPos,
      orientation: { direction, up },
    });
  }

  _updateSide(state, side) {
    const dist = this._sizes.side * this._zoom;
    const carPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(carPos);
    const hdgRad = Cesium.Math.toRadians(state.heading);

    const sideEast = side * Math.cos(hdgRad) * dist;
    const sideNorth = side * -Math.sin(hdgRad) * dist;

    const offsetENU = new Cesium.Cartesian3(sideEast, sideNorth, dist * 0.15);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const camPos = Cesium.Cartesian3.add(carPos, offsetWorld, new Cesium.Cartesian3());

    const direction = Cesium.Cartesian3.subtract(carPos, camPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(camPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: camPos,
      orientation: { direction, up },
    });
  }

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

  _updateOrbit(state, dt) {
    this._orbitAngle += dt * 0.3;
    const dist = this._sizes.orbit * this._zoom;

    const carPos = Cesium.Cartesian3.fromDegrees(state.lon, state.lat, state.alt);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(carPos);

    const orbitEast = Math.cos(this._orbitAngle) * dist;
    const orbitNorth = Math.sin(this._orbitAngle) * dist;
    const orbitUp = dist * 0.35;

    const offsetENU = new Cesium.Cartesian3(orbitEast, orbitNorth, orbitUp);
    const rotMat = Cesium.Matrix4.getMatrix3(transform, new Cesium.Matrix3());
    const offsetWorld = Cesium.Matrix3.multiplyByVector(rotMat, offsetENU, new Cesium.Cartesian3());
    const camPos = Cesium.Cartesian3.add(carPos, offsetWorld, new Cesium.Cartesian3());

    const direction = Cesium.Cartesian3.subtract(carPos, camPos, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(direction, direction);
    const up = Cesium.Cartesian3.normalize(Cesium.Cartesian3.clone(camPos), new Cesium.Cartesian3());

    this._viewer.camera.setView({
      destination: camPos,
      orientation: { direction, up },
    });
  }
}
