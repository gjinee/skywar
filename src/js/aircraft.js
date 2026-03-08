import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.js';

/**
 * Procedural F-16 Fighting Falcon.
 *
 * Coordinate system (Three.js standard):
 *   NOSE at -Z, TAIL at +Z, UP = +Y, RIGHT = +X
 *
 * Real F-16: length 15.06m, wingspan 9.96m, height 4.88m.
 */
export class Aircraft {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.projectiles = [];

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x8a8f96, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide,
    });
    this.underMat = new THREE.MeshStandardMaterial({
      color: 0x6a6e74, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x33373c, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide,
    });
    this.canopyMat = new THREE.MeshPhysicalMaterial({
      color: 0x88bbdd, metalness: 0.05, roughness: 0.02,
      transmission: 0.55, thickness: 0.4, clearcoat: 1.0,
    });
    this.nozzleMat = new THREE.MeshStandardMaterial({
      color: 0x222222, metalness: 0.85, roughness: 0.15,
    });
    this.flameMat = new THREE.MeshBasicMaterial({
      color: 0xff8800, transparent: true, opacity: 0.8,
    });
    this.flameCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffdd44, transparent: true, opacity: 0.9,
    });

    this._buildFuselage();
    this._buildIntake();
    this._buildWings();
    this._buildStrakes();
    this._buildVerticalTail();
    this._buildHorizontalTails();
    this._buildVentralFins();
    this._buildCanopy();
    this._buildNozzle();
    this._buildAfterburner();
    this._buildDetails();

    this.scene.add(this.group);
  }

  /* ============== FUSELAGE (nose at -Z, tail at +Z) ============== */

  _buildFuselage() {
    const stations = [
      { z: -7.5, rx: 0.06, ry: 0.06, yOff: 0 },
      { z: -7.0, rx: 0.18, ry: 0.16, yOff: 0 },
      { z: -6.2, rx: 0.42, ry: 0.35, yOff: 0.03 },
      { z: -5.2, rx: 0.58, ry: 0.48, yOff: 0.06 },
      { z: -4.0, rx: 0.72, ry: 0.58, yOff: 0.08 },
      { z: -2.5, rx: 0.88, ry: 0.65, yOff: 0.08 },
      { z: -1.0, rx: 1.05, ry: 0.72, yOff: 0.06 },
      { z:  0.5, rx: 1.10, ry: 0.74, yOff: 0.05 },
      { z:  2.0, rx: 1.05, ry: 0.70, yOff: 0.04 },
      { z:  3.5, rx: 0.92, ry: 0.64, yOff: 0.03 },
      { z:  5.0, rx: 0.78, ry: 0.58, yOff: 0.02 },
      { z:  6.2, rx: 0.62, ry: 0.50, yOff: 0.01 },
      { z:  7.0, rx: 0.52, ry: 0.44, yOff: 0 },
      { z:  7.5, rx: 0.48, ry: 0.40, yOff: 0 },
    ];
    const geo = this._loftEllipses(stations, 20);
    this.group.add(new THREE.Mesh(geo, this.bodyMat));

    const bellyGeo = new THREE.PlaneGeometry(1.8, 13);
    const belly = new THREE.Mesh(bellyGeo, this.underMat);
    belly.rotation.x = -Math.PI / 2;
    belly.position.set(0, -0.68, 0);
    this.group.add(belly);
  }

  _loftEllipses(stations, segs) {
    const vertices = [];
    const indices = [];
    for (let s = 0; s < stations.length; s++) {
      const { z, rx, ry, yOff } = stations[s];
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        let y = sinT * ry + yOff;
        if (sinT < -0.2) y += Math.abs(sinT + 0.2) * 0.15;
        vertices.push(cosT * rx, y, z);
      }
    }
    const ring = segs + 1;
    for (let s = 0; s < stations.length - 1; s++) {
      for (let i = 0; i < segs; i++) {
        const a = s * ring + i, b = a + 1, c = (s + 1) * ring + i, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /* ============== CHIN INTAKE ============== */

  _buildIntake() {
    const bodyGeo = new THREE.BoxGeometry(0.85, 0.40, 4.0);
    const body = new THREE.Mesh(bodyGeo, this.bodyMat);
    body.position.set(0, -0.55, -4.5);
    this.group.add(body);

    const splitterGeo = new THREE.BoxGeometry(1.0, 0.02, 1.5);
    const splitter = new THREE.Mesh(splitterGeo, this.bodyMat);
    splitter.position.set(0, -0.38, -5.8);
    this.group.add(splitter);

    const openGeo = new THREE.PlaneGeometry(0.75, 0.38);
    const open = new THREE.Mesh(openGeo, new THREE.MeshBasicMaterial({ color: 0x050505 }));
    open.position.set(0, -0.55, -6.51);
    this.group.add(open);

    const ductGeo = new THREE.BoxGeometry(0.65, 0.32, 8.0);
    const duct = new THREE.Mesh(ductGeo, this.darkMat);
    duct.position.set(0, -0.60, -0.5);
    this.group.add(duct);
  }

  /* ============== WINGS (separate shapes — no scale.x mirroring) ============== */
  /*  ExtrudeGeometry in XY plane, rotated -PI/2 around X:
   *    Shape X → World X (spanwise)
   *    Shape Y → World -Z (positive Y = forward = toward nose at -Z)
   *    Extrude  → World +Y (thickness)                                        */

  _buildWings() {
    const ext = {
      depth: 0.10, bevelEnabled: true,
      bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1,
    };

    for (const side of [1, -1]) {
      const s = new THREE.Shape();
      s.moveTo(0, 2.0);                    // root LE (forward)
      s.lineTo(side * 5.0, -2.2);          // tip LE (swept 40°)
      s.lineTo(side * 5.0, -3.4);          // tip TE
      s.lineTo(0, -2.5);                   // root TE
      s.closePath();

      const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(s, ext), this.bodyMat);
      wing.rotation.x = -Math.PI / 2;
      wing.position.set(0, -0.50, 0.5);
      this.group.add(wing);
    }
  }

  /* ============== LEX STRAKES ============== */

  _buildStrakes() {
    const ext = { depth: 0.05, bevelEnabled: false };

    for (const side of [1, -1]) {
      const s = new THREE.Shape();
      s.moveTo(0, 1.5);
      s.lineTo(side * 1.2, 4.2);
      s.lineTo(0, -0.5);
      s.closePath();

      const strake = new THREE.Mesh(new THREE.ExtrudeGeometry(s, ext), this.bodyMat);
      strake.rotation.x = -Math.PI / 2;
      strake.position.set(0, -0.32, -0.5);
      this.group.add(strake);
    }
  }

  /* ============== VERTICAL TAIL ============== */

  _buildVerticalTail() {
    const vtShape = new THREE.Shape();
    vtShape.moveTo(0, 0);
    vtShape.lineTo(3.5, 0);
    vtShape.lineTo(2.4, 3.8);
    vtShape.lineTo(1.5, 3.8);
    vtShape.closePath();

    const vtGeo = new THREE.ExtrudeGeometry(vtShape, {
      depth: 0.06, bevelEnabled: true,
      bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1,
    });
    const vt = new THREE.Mesh(vtGeo, this.bodyMat);
    vt.rotation.y = Math.PI / 2;
    vt.position.set(0, 0.40, 5.2);
    this.group.add(vt);

    // Dorsal spine
    const spineGeo = new THREE.BoxGeometry(0.06, 0.4, 3.0);
    const spine = new THREE.Mesh(spineGeo, this.bodyMat);
    spine.position.set(0, 0.65, 3.5);
    this.group.add(spine);
  }

  /* ============== HORIZONTAL TAILS (tailerons) ============== */

  _buildHorizontalTails() {
    const ext = {
      depth: 0.05, bevelEnabled: true,
      bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1,
    };

    for (const side of [1, -1]) {
      const s = new THREE.Shape();
      s.moveTo(0, 1.2);
      s.lineTo(side * 2.8, -0.8);
      s.lineTo(side * 2.8, -1.4);
      s.lineTo(0, -1.2);
      s.closePath();

      const ht = new THREE.Mesh(new THREE.ExtrudeGeometry(s, ext), this.bodyMat);
      ht.rotation.x = -Math.PI / 2;
      ht.position.set(0, -0.15, 5.8);
      this.group.add(ht);
    }
  }

  /* ============== VENTRAL FINS ============== */

  _buildVentralFins() {
    const vfShape = new THREE.Shape();
    vfShape.moveTo(0, 0);
    vfShape.lineTo(1.2, 0);
    vfShape.lineTo(0.6, -1.0);
    vfShape.closePath();

    const vfGeo = new THREE.ExtrudeGeometry(vfShape, { depth: 0.025, bevelEnabled: false });

    for (const side of [1, -1]) {
      const vf = new THREE.Mesh(vfGeo, this.darkMat);
      vf.rotation.y = Math.PI / 2;
      vf.position.set(side * 0.35, -0.65, 5.5);
      this.group.add(vf);
    }
  }

  /* ============== BUBBLE CANOPY ============== */

  _buildCanopy() {
    const canopyGeo = new THREE.SphereGeometry(0.55, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const canopy = new THREE.Mesh(canopyGeo, this.canopyMat);
    canopy.scale.set(0.80, 0.85, 2.8);
    canopy.position.set(0, 0.32, -4.4);
    this.group.add(canopy);

    const bowGeo = new THREE.TorusGeometry(0.48, 0.015, 6, 24, Math.PI);
    const bow = new THREE.Mesh(bowGeo, this.darkMat);
    bow.rotation.y = Math.PI / 2;
    bow.scale.set(0.65, 0.82, 1.0);
    bow.position.set(0, 0.38, -5.8);
    this.group.add(bow);
  }

  /* ============== NOZZLE ============== */

  _buildNozzle() {
    const nozGeo = new THREE.CylinderGeometry(0.48, 0.42, 1.5, 20);
    nozGeo.rotateX(Math.PI / 2);
    const nozzle = new THREE.Mesh(nozGeo, this.nozzleMat);
    nozzle.position.set(0, -0.05, 7.8);
    this.group.add(nozzle);

    const innerGeo = new THREE.CylinderGeometry(0.40, 0.32, 0.6, 16);
    innerGeo.rotateX(Math.PI / 2);
    const inner = new THREE.Mesh(innerGeo, this.nozzleMat);
    inner.position.set(0, -0.05, 8.3);
    this.group.add(inner);

    const ringGeo = new THREE.RingGeometry(0.06, 0.32, 20);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x080808, side: THREE.DoubleSide }));
    ring.position.set(0, -0.05, 8.56);
    this.group.add(ring);
  }

  /* ============== AFTERBURNER ============== */

  _buildAfterburner() {
    const flameGeo = new THREE.ConeGeometry(0.30, 3.5, 12);
    flameGeo.rotateX(Math.PI / 2);
    this.flame = new THREE.Mesh(flameGeo, this.flameMat);
    this.flame.position.set(0, -0.05, 10.5);
    this.flame.visible = false;
    this.group.add(this.flame);

    const coreGeo = new THREE.ConeGeometry(0.12, 2.5, 8);
    coreGeo.rotateX(Math.PI / 2);
    this.flameCore = new THREE.Mesh(coreGeo, this.flameCoreMat);
    this.flameCore.position.set(0, -0.05, 10.0);
    this.flameCore.visible = false;
    this.group.add(this.flameCore);

    this.afterburnerLight = new THREE.PointLight(0xff6600, 0, 15);
    this.afterburnerLight.position.set(0, -0.05, 9.0);
    this.group.add(this.afterburnerLight);
  }

  /* ============== DETAILS ============== */

  _buildDetails() {
    const railGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6);
    railGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo.clone(), this.darkMat);
      rail.position.set(side * 4.7, -0.50, 1.5);
      this.group.add(rail);

      const mGeo = new THREE.CylinderGeometry(0.05, 0.04, 2.4, 6);
      mGeo.rotateX(Math.PI / 2);
      const missile = new THREE.Mesh(mGeo, new THREE.MeshStandardMaterial({
        color: 0xcccccc, metalness: 0.3, roughness: 0.6,
      }));
      missile.position.set(side * 4.7, -0.58, 1.5);
      this.group.add(missile);
    }

    // Pylons
    const pylonGeo = new THREE.BoxGeometry(0.04, 0.25, 0.6);
    for (const { x, z } of [{ x: 1.8, z: 0.8 }, { x: 2.8, z: 1.0 }, { x: 3.8, z: 1.3 }]) {
      for (const side of [1, -1]) {
        const pylon = new THREE.Mesh(pylonGeo.clone(), this.bodyMat);
        pylon.position.set(side * x, -0.68, z);
        this.group.add(pylon);
      }
    }

    // Pitot
    const pitotGeo = new THREE.CylinderGeometry(0.01, 0.008, 1.0, 4);
    pitotGeo.rotateX(Math.PI / 2);
    const pitot = new THREE.Mesh(pitotGeo, this.darkMat);
    pitot.position.set(0, 0.02, -8.0);
    this.group.add(pitot);

    // Nav lights
    const navGeo = new THREE.SphereGeometry(0.05, 6, 6);
    const g = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: 0x00ff44 }));
    g.position.set(4.8, -0.48, 1.0);
    this.group.add(g);
    const r = new THREE.Mesh(navGeo.clone(), new THREE.MeshBasicMaterial({ color: 0xff0022 }));
    r.position.set(-4.8, -0.48, 1.0);
    this.group.add(r);
    const w = new THREE.Mesh(navGeo.clone(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    w.position.set(0, 0.40, 7.5);
    this.group.add(w);

    this._strobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff3333 })
    );
    this._strobe.position.set(0, 4.2, 6.0);
    this.group.add(this._strobe);
    this._strobeTime = 0;
  }

  /* ============== PUBLIC API ============== */

  getMesh() { return this.group; }

  setThrottle(value) {
    const t = Math.max(0, Math.min(1, value));
    const active = t > 0.5;
    this.flame.visible = active;
    this.flameCore.visible = active;

    if (active) {
      const i = (t - 0.5) * 2;
      this.flame.scale.z = 0.5 + i;
      this.flameCore.scale.z = (0.5 + i) * 0.85;
      this.flame.position.z = 10.5 + i * 1.5;
      this.flameCore.position.z = 10.0 + i * 1.0;
      this.flameMat.opacity = 0.5 + i * 0.4;
      this.flameCoreMat.opacity = 0.6 + i * 0.35;
      this.afterburnerLight.intensity = i * 4;
      this.afterburnerLight.color.setHex(i > 0.7 ? 0xffaa22 : 0xff6600);
      const f = 0.92 + Math.random() * 0.16;
      this.flame.scale.x = f;
      this.flame.scale.y = f;
    } else {
      this.afterburnerLight.intensity = 0;
    }

    if (this._strobe) {
      this._strobeTime += 0.016;
      this._strobe.visible = Math.sin(this._strobeTime * 8) > 0.7;
    }
  }

  fire() {
    const tracerGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffff66 });
    const tracer = new THREE.Mesh(tracerGeo, tracerMat);
    tracer.add(new THREE.PointLight(0xffff66, 0.5, 5));

    const noseWorld = new THREE.Vector3(0, -0.2, -8.0)
      .applyMatrix4(this.group.matrixWorld);
    tracer.position.copy(noseWorld);

    const fwd = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.group.quaternion).normalize();

    this.scene.add(tracer);
    this.projectiles.push({
      mesh: tracer, velocity: fwd.multiplyScalar(300), age: 0, maxAge: 2,
    });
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
      p.mesh.material.opacity = 1 - p.age / p.maxAge;
      p.mesh.material.transparent = true;
    }
  }

  dispose() {
    this.group.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat.dispose();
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
