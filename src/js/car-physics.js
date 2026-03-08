// car-physics.js — Arcade-style car driving physics engine
// All internal calculations in metric (meters, m/s, radians).
// Speed exposed to callers in km/h.

const MAX_SPEED       = 60;    // m/s (~216 km/h)
const REVERSE_MAX     = 15;    // m/s max reverse speed
const ACCELERATION    = 12;    // m/s² at full gas
const BRAKE_DECEL     = 20;    // m/s² braking deceleration
const FRICTION_DECEL  = 5;     // m/s² rolling resistance
const HANDBRAKE_DECEL = 30;    // m/s² handbrake deceleration
const STEER_RATE      = 2.5;   // rad/s steering input rate
const MAX_STEER_ANGLE = 0.6;   // rad max wheel angle
const WHEELBASE       = 2.7;   // meters between axles
const EARTH_RADIUS    = 6371000; // meters

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MPS_TO_KMH = 3.6;

// Scratch variables — reused every frame to minimize GC
let _dNorth = 0;
let _dEast  = 0;
let _cosLat = 0;
let _targetSteer = 0;
let _steerDelta  = 0;
let _maxSteerAtSpeed = 0;
let _speedFactor = 0;
let _headingRate = 0;
let _tanSteer = 0;
let _absSpeed = 0;
let _accel = 0;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(rad) {
  // CRITICAL: while-loop with NaN/Infinity = infinite loop = browser freeze!
  if (!isFinite(rad)) return 0;
  rad = rad % (2 * Math.PI);
  if (rad > Math.PI) rad -= 2 * Math.PI;
  if (rad < -Math.PI) rad += 2 * Math.PI;
  return rad;
}

function safeNumber(val, fallback) {
  return isFinite(val) ? val : fallback;
}

export class CarPhysicsEngine {
  constructor(initialLat = 0, initialLon = 0, initialHeading = 0) {
    // Geographic position
    this.lat = initialLat;   // degrees
    this.lon = initialLon;   // degrees
    this.altitude = 0;       // meters — set by terrain

    // Orientation (radians)
    this.heading = initialHeading * DEG_TO_RAD; // input in degrees, stored as radians

    // Speed (m/s, signed: positive = forward, negative = reverse)
    this.speed = 0;

    // Steering
    this.steerAngle = 0; // current wheel angle in radians

    // Throttle (0..1)
    this.throttle = 0;

    // Terrain height from external source
    this.terrainHeight = 0;
  }

  /**
   * Set the terrain height at the car's current position.
   * @param {number} h — terrain elevation in meters
   */
  setTerrainHeight(h) {
    this.terrainHeight = safeNumber(h, 0);
  }

  /**
   * Externally override position (for road snapping).
   */
  setPosition(lat, lon) {
    this.lat = safeNumber(lat, this.lat);
    this.lon = safeNumber(lon, this.lon);
  }

  /**
   * Advance the simulation by dt seconds.
   * @param {number} dt — time step in seconds
   * @param {object} inputs — control inputs for this frame
   *   gas:        bool — accelerate forward
   *   brake:      bool — brake (or reverse if stopped)
   *   steerLeft:  bool — turn wheels left
   *   steerRight: bool — turn wheels right
   *   handbrake:  bool — handbrake (high deceleration)
   */
  update(dt, inputs = {}) {
    const {
      gas       = false,
      brake     = false,
      steerLeft = false,
      steerRight = false,
      handbrake = false,
    } = inputs;

    _absSpeed = Math.abs(this.speed);

    // ─── Steering ──────────────────────────────────────────────
    // Speed-sensitive max steer angle: reduce at high speed for stability
    _speedFactor = clamp(_absSpeed / MAX_SPEED, 0, 1);
    _maxSteerAtSpeed = MAX_STEER_ANGLE * (1 - 0.6 * _speedFactor);

    // Determine target steer angle from input
    _targetSteer = 0;
    if (steerLeft)  _targetSteer -= _maxSteerAtSpeed;
    if (steerRight) _targetSteer += _maxSteerAtSpeed;

    // Smooth steer angle toward target
    _steerDelta = _targetSteer - this.steerAngle;
    if (Math.abs(_steerDelta) < STEER_RATE * dt) {
      this.steerAngle = _targetSteer;
    } else {
      this.steerAngle += Math.sign(_steerDelta) * STEER_RATE * dt;
    }

    // Auto-center when no steering input
    if (!steerLeft && !steerRight) {
      // Quick exponential decay back to center
      this.steerAngle *= Math.max(1 - 5 * dt, 0);
      // Snap to zero when close
      if (Math.abs(this.steerAngle) < 0.01) this.steerAngle = 0;
    }

    this.steerAngle = clamp(this.steerAngle, -MAX_STEER_ANGLE, MAX_STEER_ANGLE);

    // ─── Acceleration / Braking ────────────────────────────────
    _accel = 0;

    if (handbrake) {
      // Handbrake: strong deceleration toward zero
      if (_absSpeed > 0.1) {
        _accel = -Math.sign(this.speed) * HANDBRAKE_DECEL;
      } else {
        this.speed = 0;
      }
    } else if (gas && brake) {
      // Both pressed: brake takes priority
      if (_absSpeed > 0.1) {
        _accel = -Math.sign(this.speed) * BRAKE_DECEL;
      } else {
        this.speed = 0;
      }
    } else if (gas) {
      // Gas: accelerate forward
      if (this.speed < 0) {
        // If reversing, gas first brakes to stop
        _accel = BRAKE_DECEL;
      } else {
        _accel = ACCELERATION * (1 - _speedFactor); // diminishing returns near max
        _accel = Math.max(_accel, ACCELERATION * 0.1); // minimum push
      }
      this.throttle = clamp(this.throttle + 3 * dt, 0, 1);
    } else if (brake) {
      // Brake: decelerate or reverse
      if (this.speed > 0.5) {
        // Moving forward: brake
        _accel = -BRAKE_DECEL;
      } else if (this.speed > -REVERSE_MAX) {
        // Stopped or slow: go into reverse
        this.speed = Math.min(this.speed, 0); // ensure not creeping forward
        _accel = -ACCELERATION * 0.5; // reverse acceleration is weaker
      }
      this.throttle = clamp(this.throttle - 3 * dt, 0, 1);
    } else {
      // No gas/brake: rolling friction
      if (_absSpeed > 0.1) {
        _accel = -Math.sign(this.speed) * FRICTION_DECEL;
      } else {
        this.speed = 0;
      }
      this.throttle = clamp(this.throttle - 2 * dt, 0, 1);
    }

    // Apply acceleration
    this.speed += _accel * dt;

    // Clamp speed to limits
    this.speed = clamp(this.speed, -REVERSE_MAX, MAX_SPEED);

    // Stop jitter near zero
    if (!gas && !brake && Math.abs(this.speed) < 0.3) {
      this.speed = 0;
    }

    // ─── Bicycle Model Heading ─────────────────────────────────
    // heading_rate = (speed / WHEELBASE) * tan(steerAngle)
    _tanSteer = Math.tan(this.steerAngle);
    _tanSteer = isFinite(_tanSteer) ? _tanSteer : 0;

    _headingRate = (this.speed / WHEELBASE) * _tanSteer;
    this.heading += _headingRate * dt;
    this.heading = normalizeAngle(this.heading);

    // ─── Position Update ───────────────────────────────────────
    // Forward velocity projected onto heading
    _dNorth = this.speed * Math.cos(this.heading) * dt; // meters north
    _dEast  = this.speed * Math.sin(this.heading) * dt; // meters east

    // Convert displacement to lat/lon deltas (same math as flight.js)
    this.lat += (_dNorth / EARTH_RADIUS) * RAD_TO_DEG;
    this.lat = clamp(this.lat, -89.9, 89.9); // prevent pole singularity

    _cosLat = Math.max(Math.cos(this.lat * DEG_TO_RAD), 0.001); // never zero
    this.lon += (_dEast / (EARTH_RADIUS * _cosLat)) * RAD_TO_DEG;

    // Wrap longitude
    if (this.lon > 180)  this.lon -= 360;
    if (this.lon < -180) this.lon += 360;

    // ─── Altitude: follow terrain ──────────────────────────────
    this.altitude = this.terrainHeight;

    // ─── NaN Safety ────────────────────────────────────────────
    if (isNaN(this.speed) || isNaN(this.lat) || isNaN(this.lon) || isNaN(this.heading)) {
      console.warn('[CarPhysicsEngine] NaN detected, resetting state');
      this.speed = 0;
      this.steerAngle = 0;
      this.heading = 0;
      this.throttle = 0;
    }
  }

  /**
   * Return the current car state snapshot.
   * Speed in km/h; altitude in meters; angles in degrees.
   */
  getState() {
    _absSpeed = Math.abs(this.speed);

    // Determine gear
    let gear = 'N';
    if (this.speed > 0.1)       gear = 'D';
    else if (this.speed < -0.1) gear = 'R';

    // Simulated RPM: idle 800, linear scale with speed to redline ~7000
    let rpm = 800;
    if (_absSpeed > 0.1) {
      // Simulate gear ratios with a sawtooth: speed maps through ~5 gears
      const gearRatio = (_absSpeed / MAX_SPEED); // 0..1 overall
      // Sawtooth within each of 5 gears for realistic RPM cycling
      const gearIndex = Math.min(Math.floor(gearRatio * 5), 4);
      const gearProgress = (gearRatio * 5) - gearIndex;
      rpm = 1200 + gearProgress * 5800; // 1200..7000 within each gear
    }

    return {
      lat:        this.lat,
      lon:        this.lon,
      alt:        this.altitude,
      heading:    ((this.heading * RAD_TO_DEG) % 360 + 360) % 360, // 0..360
      pitch:      0, // car stays level (no pitch simulation)
      roll:       0, // car stays level (no roll simulation)
      speed:      _absSpeed * MPS_TO_KMH,         // km/h (always positive for display)
      speedMps:   this.speed,                       // m/s (signed)
      throttle:   Math.round(this.throttle * 100),  // 0..100
      steerAngle: this.steerAngle * RAD_TO_DEG,     // degrees
      gear:       gear,
      rpm:        Math.round(rpm),
    };
  }
}
