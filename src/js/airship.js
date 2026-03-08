import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.js';

/**
 * Procedural airship/blimp model built from Three.js primitives.
 * A large, slow-flying dirigible (~80m long envelope).
 */
export class Airship {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.projectiles = [];

    // Materials
    this.envelopeMat = new THREE.MeshStandardMaterial({
      color: 0xc8c8d0,
      metalness: 0.1,
      roughness: 0.7,
    });
    this.gondolaMat = new THREE.MeshStandardMaterial({
      color: 0x2a2a3a,
      metalness: 0.6,
      roughness: 0.3,
    });
    this.finMat = new THREE.MeshStandardMaterial({
      color: 0xa0a0b0,
      metalness: 0.2,
      roughness: 0.5,
    });
    this.windowMat = new THREE.MeshStandardMaterial({
      color: 0x88ccff,
      metalness: 0.9,
      roughness: 0.1,
      transparent: true,
      opacity: 0.6,
      emissive: 0x224466,
      emissiveIntensity: 0.3,
    });
    this.propMat = new THREE.MeshStandardMaterial({
      color: 0x3a3a3a,
      metalness: 0.7,
      roughness: 0.3,
    });

    this._buildEnvelope();
    this._buildGondola();
    this._buildFins();
    this._buildEngines();
    this._buildStripes();

    this.scene.add(this.group);
  }

  // ── Main Envelope (balloon body) ────────────────────────────

  _buildEnvelope() {
    // Elongated ellipsoid for the gas envelope
    const geo = new THREE.SphereGeometry(8, 24, 16);
    const envelope = new THREE.Mesh(geo, this.envelopeMat);
    envelope.scale.set(1, 0.85, 4.5); // ~80m long, ~16m diameter
    envelope.position.set(0, 0, 0);
    this.group.add(envelope);
  }

  // ── Gondola (cabin underneath) ──────────────────────────────

  _buildGondola() {
    // Box-shaped gondola underneath
    const gondolaGeo = new THREE.BoxGeometry(3, 1.5, 12);
    const gondola = new THREE.Mesh(gondolaGeo, this.gondolaMat);
    gondola.position.set(0, -8, -2);
    this.group.add(gondola);

    // Windows along both sides
    const windowGeo = new THREE.PlaneGeometry(0.6, 0.4);
    for (let i = 0; i < 6; i++) {
      const rightWin = new THREE.Mesh(windowGeo, this.windowMat);
      rightWin.position.set(1.51, -7.8, -5 + i * 2);
      rightWin.rotation.y = Math.PI / 2;
      this.group.add(rightWin);

      const leftWin = new THREE.Mesh(windowGeo, this.windowMat);
      leftWin.position.set(-1.51, -7.8, -5 + i * 2);
      leftWin.rotation.y = -Math.PI / 2;
      this.group.add(leftWin);
    }

    // Front observation window
    const frontWinGeo = new THREE.PlaneGeometry(2, 1);
    const frontWin = new THREE.Mesh(frontWinGeo, this.windowMat);
    frontWin.position.set(0, -7.6, 4.01);
    this.group.add(frontWin);

    // Suspension cables (lines connecting envelope to gondola)
    const cableMat = new THREE.LineBasicMaterial({ color: 0x666666 });
    const cablePositions = [
      [-1.2, -3], [1.2, -3], [-1.2, 3], [1.2, 3],
    ];
    for (const [x, z] of cablePositions) {
      const points = [
        new THREE.Vector3(x * 0.8, -6.5, z),
        new THREE.Vector3(x, -8, z * 0.8),
      ];
      const cableGeo = new THREE.BufferGeometry().setFromPoints(points);
      const cable = new THREE.Line(cableGeo, cableMat);
      this.group.add(cable);
    }
  }

  // ── Tail Fins ───────────────────────────────────────────────

  _buildFins() {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(-8, 0);
    finShape.lineTo(-6, 5);
    finShape.lineTo(-1, 4);
    finShape.closePath();

    const extSettings = { depth: 0.1, bevelEnabled: false };
    const finGeo = new THREE.ExtrudeGeometry(finShape, extSettings);

    // Vertical fins (top and bottom)
    const topFin = new THREE.Mesh(finGeo, this.finMat);
    topFin.rotation.z = -Math.PI / 2;
    topFin.rotation.y = Math.PI / 2;
    topFin.position.set(0, 3, -32);
    this.group.add(topFin);

    const bottomFin = new THREE.Mesh(finGeo, this.finMat);
    bottomFin.rotation.z = Math.PI / 2;
    bottomFin.rotation.y = Math.PI / 2;
    bottomFin.position.set(0, -3, -32);
    this.group.add(bottomFin);

    // Horizontal fins (left and right)
    const hFinGeo = new THREE.ExtrudeGeometry(finShape, extSettings);
    const rightFin = new THREE.Mesh(hFinGeo, this.finMat);
    rightFin.rotation.x = -Math.PI / 2;
    rightFin.position.set(0, 0, -32);
    this.group.add(rightFin);

    const leftFin = new THREE.Mesh(hFinGeo, this.finMat);
    leftFin.rotation.x = -Math.PI / 2;
    leftFin.scale.y = -1;
    leftFin.position.set(0, 0, -32);
    this.group.add(leftFin);
  }

  // ── Engine Pods ─────────────────────────────────────────────

  _buildEngines() {
    const nacGeo = new THREE.CylinderGeometry(0.6, 0.6, 2, 12);
    nacGeo.rotateX(Math.PI / 2);

    // Right engine
    const rightNac = new THREE.Mesh(nacGeo, this.gondolaMat);
    rightNac.position.set(4, -5, -5);
    this.group.add(rightNac);

    // Left engine
    const leftNac = new THREE.Mesh(nacGeo, this.gondolaMat);
    leftNac.position.set(-4, -5, -5);
    this.group.add(leftNac);

    // Propeller discs (spinning visual)
    const propGeo = new THREE.CircleGeometry(1.2, 3); // triangle for prop
    this._rightProp = new THREE.Mesh(propGeo, this.propMat);
    this._rightProp.position.set(4, -5, -3.9);
    this.group.add(this._rightProp);

    this._leftProp = new THREE.Mesh(propGeo, this.propMat);
    this._leftProp.position.set(-4, -5, -3.9);
    this.group.add(this._leftProp);
  }

  // ── Decorative Stripes ──────────────────────────────────────

  _buildStripes() {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xff2d55,
      metalness: 0.1,
      roughness: 0.6,
    });

    // Red stripe around the middle
    const stripeGeo = new THREE.TorusGeometry(8, 0.3, 8, 32);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.set(1, 0.85, 1);
    stripe.position.set(0, 0, 5);
    this.group.add(stripe);

    const stripe2 = new THREE.Mesh(stripeGeo, stripeMat);
    stripe2.rotation.x = Math.PI / 2;
    stripe2.scale.set(1, 0.85, 1);
    stripe2.position.set(0, 0, -5);
    this.group.add(stripe2);
  }

  // ── Public API (matches Aircraft interface) ─────────────────

  getMesh() {
    return this.group;
  }

  setThrottle(value) {
    // Spin propellers based on throttle
    const speed = Math.max(0, Math.min(1, value));
    if (this._rightProp) {
      this._rightProp.rotation.z += speed * 0.5 + 0.05;
    }
    if (this._leftProp) {
      this._leftProp.rotation.z -= speed * 0.5 + 0.05;
    }
  }

  fire() {
    const tracerGeo = new THREE.SphereGeometry(0.15, 6, 6);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xff6644 });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);

    const tracerLight = new THREE.PointLight(0xff6644, 0.5, 6);
    tracer.add(tracerLight);

    const noseLocal = new THREE.Vector3(0, -8, 5);
    const noseWorld = noseLocal.clone().applyMatrix4(this.group.matrixWorld);
    tracer.position.copy(noseWorld);

    const forward = new THREE.Vector3(0, 0, 1);
    forward.applyQuaternion(this.group.quaternion).normalize();

    const projectile = {
      mesh: tracer,
      velocity: forward.multiplyScalar(150), // slower muzzle velocity
      age: 0,
      maxAge: 3,
    };

    this.scene.add(tracer);
    this.projectiles.push(projectile);
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;

      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
        continue;
      }

      p.mesh.position.addScaledVector(p.velocity, dt);
      const fade = 1 - p.age / p.maxAge;
      p.mesh.material.opacity = fade;
      p.mesh.material.transparent = true;
    }
  }

  dispose() {
    this.group.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.projectiles.length = 0;
    this.scene.remove(this.group);
  }
}
