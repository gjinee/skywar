// flight.js — Arcade-style flight physics engine
// All internal calculations in metric (meters, m/s, radians).
// Speed exposed to callers in knots.

const GRAVITY = 9.81;
const MAX_SPEED = 411; // m/s (~800 kts)
const MIN_SPEED = 30; // m/s (~58 kts, stall speed)
const THROTTLE_ACCEL = 50; // m/s^2 at full throttle
const DRAG_COEFF = 0.001;
const LIFT_FACTOR = 0.5;
const ROLL_RATE = 2.0; // rad/s
const PITCH_RATE = 1.5; // rad/s
const YAW_RATE = 0.8; // rad/s
const EARTH_RADIUS = 6371000; // meters

const MIN_ALT = 10; // meters
const MAX_ALT = 20000; // meters

const MPS_TO_KNOTS = 1.94384;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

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

export class FlightEngine {
  constructor(initialLat = 0, initialLon = 0, initialAlt = 1000, initialHeading = 0) {
    // Geographic position
    this.lat = initialLat; // degrees
    this.lon = initialLon; // degrees
    this.alt = Math.max(initialAlt, MIN_ALT); // meters

    // Orientation (radians)
    this.heading = initialHeading * DEG_TO_RAD; // input in degrees
    this.pitch = 0; // positive = nose up
    this.roll = 0; // positive = right wing down

    // Speed and throttle
    this.speed = 80; // m/s — comfortable starting airspeed
    this.throttle = 0.5; // 0..1
    this.verticalSpeed = 0; // m/s, positive = climbing

    // Velocity components in local frame (m/s)
    this.vx = 0; // east
    this.vy = 0; // up
    this.vz = 0; // north
  }

  /**
   * Advance the simulation by dt seconds.
   * @param {number} dt — time step in seconds
   * @param {object} inputs — control inputs for this frame
   *   throttle: -1..1  (S/W mapped to decrease/increase)
   *   pitch:    -1..1  (ArrowDown/ArrowUp mapped to nose-down/nose-up)
   *   roll:     -1..1  (ArrowLeft/ArrowRight mapped to left/right roll)
   *   yaw:      -1..1  (A/D mapped to left/right yaw)
   */
  update(dt, inputs = {}) {
    const {
      throttle: throttleInput = 0,
      pitch: pitchInput = 0,
      roll: rollInput = 0,
      yaw: yawInput = 0,
    } = inputs;

    // --- Throttle ---
    this.throttle = clamp(this.throttle + throttleInput * dt, 0, 1);

    // --- Orientation rates ---
    // Roll: direct control
    this.roll += rollInput * ROLL_RATE * dt;
    // Auto-center roll gently when no input
    if (rollInput === 0) {
      this.roll *= 1 - 1.5 * dt; // exponential decay
    }
    // Cap at ±75 degrees (NOT 90!) — tan(90°) = Infinity crashes physics
    this.roll = clamp(this.roll, -1.309, 1.309);

    // Pitch: direct control
    this.pitch += pitchInput * PITCH_RATE * dt;
    // Auto-center pitch gently when no input
    if (pitchInput === 0) {
      this.pitch *= 1 - 0.8 * dt;
    }
    this.pitch = clamp(this.pitch, -Math.PI / 4, Math.PI / 4); // +/-45 degrees

    // Yaw / heading from rudder
    this.heading += yawInput * YAW_RATE * dt;

    // Banking turn: roll angle drives heading change
    const tanRoll = Math.tan(this.roll);
    const bankTurnRate = isFinite(tanRoll)
      ? (GRAVITY * tanRoll) / Math.max(this.speed, MIN_SPEED)
      : 0;
    this.heading += bankTurnRate * dt;
    this.heading = normalizeAngle(this.heading);

    // --- Thrust ---
    const thrust = this.throttle * THROTTLE_ACCEL;

    // --- Drag (proportional to speed squared) ---
    const drag = DRAG_COEFF * this.speed * this.speed;

    // --- Net forward acceleration ---
    const accel = thrust - drag;
    this.speed += accel * dt;
    this.speed = clamp(this.speed, 0, MAX_SPEED);

    // --- Lift ---
    // Lift scales with speed squared (simplified); acts opposite to gravity along pitch axis
    const liftMagnitude = LIFT_FACTOR * (this.speed / MAX_SPEED) * (this.speed / MAX_SPEED);
    const lift = liftMagnitude * GRAVITY; // as a fraction of G

    // Vertical component: lift acts along the aircraft's up axis (reduced by roll),
    // pitch contributes a vertical speed component from forward motion
    const cosRoll = Math.cos(this.roll);
    const verticalLift = lift * cosRoll; // effective upward lift
    const pitchClimb = this.speed * Math.sin(this.pitch); // vertical from pitch

    // Target vertical speed from current pitch + net lift
    const targetVS = pitchClimb + (verticalLift - GRAVITY) * 2;
    // Smooth blend towards target (avoids jerky snapping)
    this.verticalSpeed += (targetVS - this.verticalSpeed) * Math.min(dt * 3, 1);
    this.verticalSpeed = clamp(this.verticalSpeed, -200, 200);

    // --- Position update ---
    // Horizontal ground speed (forward component projected onto ground plane)
    const groundSpeed = this.speed * Math.cos(this.pitch);

    // Velocity components in world frame
    this.vz = groundSpeed * Math.cos(this.heading); // north component
    this.vx = groundSpeed * Math.sin(this.heading); // east component
    this.vy = this.verticalSpeed;

    // Update altitude
    this.alt += this.vy * dt;
    this.alt = clamp(this.alt, MIN_ALT, MAX_ALT);

    // Ground contact: zero out vertical speed and level pitch
    if (this.alt <= MIN_ALT) {
      this.verticalSpeed = Math.max(this.verticalSpeed, 0);
      this.pitch = Math.max(this.pitch, 0);
      if (this.speed < MIN_SPEED) {
        this.speed *= 1 - 0.5 * dt; // ground friction when slow
      }
    }

    // Stall behavior: if below min speed in the air, nose drops
    if (this.speed < MIN_SPEED && this.alt > MIN_ALT) {
      this.pitch -= 0.5 * dt; // push nose down
      this.verticalSpeed -= GRAVITY * 0.5 * dt;
    }

    // Update geographic position
    // Convert local displacement to lat/lon deltas
    const dNorth = this.vz * dt; // meters north
    const dEast = this.vx * dt; // meters east

    this.lat += (dNorth / EARTH_RADIUS) * RAD_TO_DEG;
    this.lat = clamp(this.lat, -89.9, 89.9); // prevent pole singularity
    const cosLat = Math.max(Math.cos(this.lat * DEG_TO_RAD), 0.001); // never zero
    this.lon += (dEast / (EARTH_RADIUS * cosLat)) * RAD_TO_DEG;

    // Wrap longitude
    if (this.lon > 180) this.lon -= 360;
    if (this.lon < -180) this.lon += 360;

    // NaN safety — reset to sane values if physics blows up
    if (isNaN(this.speed) || isNaN(this.lat) || isNaN(this.lon) || isNaN(this.heading)) {
      console.warn('[FlightEngine] NaN detected, resetting state');
      this.speed = 80;
      this.verticalSpeed = 0;
      this.pitch = 0;
      this.roll = 0;
      this.heading = 0;
    }
  }

  /**
   * Return the current aircraft state snapshot.
   * Speed is in knots; altitude in meters; angles in degrees.
   */
  getState() {
    return {
      lat: this.lat,
      lon: this.lon,
      alt: this.alt,
      heading: ((this.heading * RAD_TO_DEG) % 360 + 360) % 360, // 0..360
      pitch: this.pitch * RAD_TO_DEG,
      roll: this.roll * RAD_TO_DEG,
      speed: this.speed * MPS_TO_KNOTS,
      throttle: Math.round(this.throttle * 100),
      verticalSpeed: this.verticalSpeed,
    };
  }
}
