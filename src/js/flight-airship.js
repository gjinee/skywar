// flight-airship.js — Flight physics for the slow-flying airship/blimp
// Much slower, more buoyant, gentle handling compared to the jet fighter.

const GRAVITY = 9.81;
const MAX_SPEED = 50;    // m/s (~97 kts) — blimps are slow
const MIN_SPEED = 0;     // can hover
const THROTTLE_ACCEL = 8; // m/s² — gentle acceleration
const DRAG_COEFF = 0.004; // higher drag
const LIFT_FACTOR = 1.2;  // buoyant — always wants to float
const ROLL_RATE = 0.3;    // rad/s — very sluggish
const PITCH_RATE = 0.4;   // rad/s
const YAW_RATE = 0.3;     // rad/s
const EARTH_RADIUS = 6371000;

const MIN_ALT = 20;
const MAX_ALT = 5000; // blimps don't go very high

const MPS_TO_KNOTS = 1.94384;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(rad) {
  if (!isFinite(rad)) return 0;
  rad = rad % (2 * Math.PI);
  if (rad > Math.PI) rad -= 2 * Math.PI;
  if (rad < -Math.PI) rad += 2 * Math.PI;
  return rad;
}

export class AirshipFlightEngine {
  constructor(initialLat = 0, initialLon = 0, initialAlt = 1000, initialHeading = 0) {
    this.lat = initialLat;
    this.lon = initialLon;
    this.alt = Math.max(initialAlt, MIN_ALT);

    this.heading = initialHeading * DEG_TO_RAD;
    this.pitch = 0;
    this.roll = 0;

    this.speed = 15;       // m/s — gentle cruising speed
    this.throttle = 0.3;
    this.verticalSpeed = 0;

    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
  }

  update(dt, inputs = {}) {
    const {
      throttle: throttleInput = 0,
      pitch: pitchInput = 0,
      roll: rollInput = 0,
      yaw: yawInput = 0,
    } = inputs;

    // --- Throttle ---
    this.throttle = clamp(this.throttle + throttleInput * 0.5 * dt, 0, 1);

    // --- Orientation (very sluggish) ---
    this.roll += rollInput * ROLL_RATE * dt;
    if (rollInput === 0) {
      this.roll *= 1 - 2.0 * dt; // strong auto-center (blimps don't stay banked)
    }
    this.roll = clamp(this.roll, -Math.PI / 6, Math.PI / 6); // max 30 deg

    this.pitch += pitchInput * PITCH_RATE * dt;
    if (pitchInput === 0) {
      this.pitch *= 1 - 1.5 * dt;
    }
    this.pitch = clamp(this.pitch, -Math.PI / 8, Math.PI / 8); // max ~22 deg

    // Yaw
    this.heading += yawInput * YAW_RATE * dt;

    // Gentle bank turning
    const bankTurnRate = (GRAVITY * Math.tan(this.roll)) / Math.max(this.speed + 5, 5);
    this.heading += bankTurnRate * dt * 0.3; // much less responsive
    this.heading = normalizeAngle(this.heading);

    // --- Thrust & Drag ---
    const thrust = this.throttle * THROTTLE_ACCEL;
    const drag = DRAG_COEFF * this.speed * this.speed;
    const accel = thrust - drag;
    this.speed += accel * dt;
    this.speed = clamp(this.speed, MIN_SPEED, MAX_SPEED);

    // --- Buoyancy (natural lift even without speed) ---
    const buoyancy = LIFT_FACTOR * GRAVITY; // always has upward force
    const pitchClimb = this.speed * Math.sin(this.pitch);
    const netVertical = pitchClimb + (buoyancy - GRAVITY) * 2;

    this.verticalSpeed = netVertical;
    this.verticalSpeed = clamp(this.verticalSpeed, -30, 30);

    // --- Position ---
    const groundSpeed = this.speed * Math.cos(this.pitch);
    this.vz = groundSpeed * Math.cos(this.heading);
    this.vx = groundSpeed * Math.sin(this.heading);
    this.vy = this.verticalSpeed;

    this.alt += this.vy * dt;
    this.alt = clamp(this.alt, MIN_ALT, MAX_ALT);

    if (this.alt <= MIN_ALT) {
      this.verticalSpeed = Math.max(this.verticalSpeed, 0);
      this.pitch = Math.max(this.pitch, 0);
    }

    const dNorth = this.vz * dt;
    const dEast = this.vx * dt;
    this.lat += (dNorth / EARTH_RADIUS) * RAD_TO_DEG;
    this.lat = clamp(this.lat, -89.9, 89.9);
    const cosLat = Math.max(Math.cos(this.lat * DEG_TO_RAD), 0.001);
    this.lon += (dEast / (EARTH_RADIUS * cosLat)) * RAD_TO_DEG;

    if (this.lon > 180) this.lon -= 360;
    if (this.lon < -180) this.lon += 360;
  }

  getState() {
    return {
      lat: this.lat,
      lon: this.lon,
      alt: this.alt,
      heading: ((this.heading * RAD_TO_DEG) % 360 + 360) % 360,
      pitch: this.pitch * RAD_TO_DEG,
      roll: this.roll * RAD_TO_DEG,
      speed: this.speed * MPS_TO_KNOTS,
      throttle: Math.round(this.throttle * 100),
      verticalSpeed: this.verticalSpeed,
    };
  }
}
