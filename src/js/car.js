import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.js';

/**
 * Procedural sedan car.
 *
 * Coordinate system (Three.js standard, matches Aircraft):
 *   NOSE (front) at -Z, TAIL (rear) at +Z, UP = +Y, RIGHT = +X
 *
 * Approximate sedan: length 4.5m, width 1.8m, height 1.4m.
 */
export class Car {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();

    /* ---------- materials ---------- */
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x2244aa, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide,
    });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x88bbdd, metalness: 0.05, roughness: 0.02,
      transmission: 0.55, thickness: 0.3, clearcoat: 1.0,
    });
    this.wheelMat = new THREE.MeshStandardMaterial({
      color: 0x222222, metalness: 0.2, roughness: 0.9,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: 0x888888, metalness: 0.8, roughness: 0.2,
    });
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xcccccc, metalness: 0.9, roughness: 0.1,
    });
    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffee });
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff0000, emissive: 0x330000, emissiveIntensity: 0.5,
    });

    /* ---------- store for cleanup ---------- */
    this._wheels = [];
    this._frontWheelPivots = [];
    this._taillightMeshes = [];

    /* ---------- build ---------- */
    this._buildBody();
    this._buildWindows();
    this._buildWheels();
    this._buildHeadlights();
    this._buildTaillights();
    this._buildBumpers();

    this.scene.add(this.group);
  }

  /* ============================================================
   *  BODY — lower body (wider trapezoidal) + upper cabin (narrower)
   * ============================================================ */
  _buildBody() {
    // ---- Lower body (box-like, slightly tapered front/rear) ----
    const lowerShape = new THREE.Shape();
    //  shape drawn in XZ plane (X = side, Z = length), then extruded along Y
    //  front at -Z, rear at +Z
    const hw = 0.90;   // half-width
    const hwF = 0.82;  // half-width at front taper
    const hwR = 0.85;  // half-width at rear taper
    lowerShape.moveTo(-hwF, -2.25);   // front-left
    lowerShape.lineTo( hwF, -2.25);   // front-right
    lowerShape.lineTo( hw,  -1.8);    // widen
    lowerShape.lineTo( hw,   1.8);    // rear widen
    lowerShape.lineTo( hwR,  2.25);   // rear-right
    lowerShape.lineTo(-hwR,  2.25);   // rear-left
    lowerShape.lineTo(-hw,   1.8);
    lowerShape.lineTo(-hw,  -1.8);
    lowerShape.closePath();

    const lowerExt = {
      depth: 0.55, bevelEnabled: true,
      bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2,
    };
    const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, lowerExt);
    // ExtrudeGeometry extrudes along +Z of shape space.
    // We drew shape in XZ, so rotate to place extrude along +Y.
    lowerGeo.rotateX(-Math.PI / 2);
    const lowerMesh = new THREE.Mesh(lowerGeo, this.bodyMat);
    // position: bottom of lower body at Y=0.30 (wheel centres at Y=0, radius 0.3)
    lowerMesh.position.set(0, 0.30, 0);
    this.group.add(lowerMesh);

    // ---- Upper cabin (narrower, greenhouse shape) ----
    const cabinShape = new THREE.Shape();
    const cw  = 0.78;  // half-width cabin
    const cwF = 0.70;  // front cabin
    const cwR = 0.74;  // rear cabin
    cabinShape.moveTo(-cwF, -0.80);   // front-left (A-pillar base)
    cabinShape.lineTo( cwF, -0.80);   // front-right
    cabinShape.lineTo( cw,  -0.50);   // side
    cabinShape.lineTo( cw,   0.80);   // rear side
    cabinShape.lineTo( cwR,  1.10);   // rear right
    cabinShape.lineTo(-cwR,  1.10);   // rear left
    cabinShape.lineTo(-cw,   0.80);
    cabinShape.lineTo(-cw,  -0.50);
    cabinShape.closePath();

    const cabinExt = {
      depth: 0.55, bevelEnabled: true,
      bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2,
    };
    const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, cabinExt);
    cabinGeo.rotateX(-Math.PI / 2);
    const cabinMesh = new THREE.Mesh(cabinGeo, this.bodyMat);
    cabinMesh.position.set(0, 0.85, 0.15);
    this.group.add(cabinMesh);

    // ---- Hood (front slope between lower body and windshield) ----
    const hoodGeo = new THREE.BoxGeometry(1.70, 0.06, 1.40);
    const hood = new THREE.Mesh(hoodGeo, this.bodyMat);
    hood.position.set(0, 0.86, -1.50);
    this.group.add(hood);

    // ---- Trunk (rear slope) ----
    const trunkGeo = new THREE.BoxGeometry(1.60, 0.06, 1.10);
    const trunk = new THREE.Mesh(trunkGeo, this.bodyMat);
    trunk.position.set(0, 0.86, 1.70);
    this.group.add(trunk);

    // ---- Roof ----
    const roofGeo = new THREE.BoxGeometry(1.52, 0.06, 1.30);
    const roof = new THREE.Mesh(roofGeo, this.bodyMat);
    roof.position.set(0, 1.42, 0.15);
    this.group.add(roof);

    // ---- Underbody panel ----
    const underGeo = new THREE.BoxGeometry(1.70, 0.04, 4.40);
    const underMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
    const under = new THREE.Mesh(underGeo, underMat);
    under.position.set(0, 0.28, 0);
    this.group.add(under);
  }

  /* ============================================================
   *  WINDOWS — windshield front/rear + side windows
   * ============================================================ */
  _buildWindows() {
    // ---- Front windshield (angled quad) ----
    const wsShape = new THREE.Shape();
    wsShape.moveTo(-0.68, 0);
    wsShape.lineTo( 0.68, 0);
    wsShape.lineTo( 0.60, 0.52);
    wsShape.lineTo(-0.60, 0.52);
    wsShape.closePath();

    const wsGeo = new THREE.ShapeGeometry(wsShape);
    const wsFront = new THREE.Mesh(wsGeo, this.glassMat);
    wsFront.rotation.x = -Math.PI * 0.30;   // tilt backward
    wsFront.position.set(0, 0.88, -0.80);
    this.group.add(wsFront);

    // ---- Rear windshield ----
    const rwShape = new THREE.Shape();
    rwShape.moveTo(-0.64, 0);
    rwShape.lineTo( 0.64, 0);
    rwShape.lineTo( 0.58, 0.48);
    rwShape.lineTo(-0.58, 0.48);
    rwShape.closePath();

    const rwGeo = new THREE.ShapeGeometry(rwShape);
    const wsRear = new THREE.Mesh(rwGeo, this.glassMat);
    wsRear.rotation.x = Math.PI * 0.25;    // tilt forward
    wsRear.rotation.y = Math.PI;           // face rearward
    wsRear.position.set(0, 0.88, 1.10);
    this.group.add(wsRear);

    // ---- Side windows (left and right, two panes each) ----
    for (const side of [1, -1]) {
      // Front side window
      const fswShape = new THREE.Shape();
      fswShape.moveTo(0, 0);
      fswShape.lineTo(0.60, 0);
      fswShape.lineTo(0.60, 0.42);
      fswShape.lineTo(0.10, 0.42);
      fswShape.closePath();

      const fswGeo = new THREE.ShapeGeometry(fswShape);
      const fsw = new THREE.Mesh(fswGeo, this.glassMat);
      fsw.rotation.y = side * (-Math.PI / 2);
      fsw.position.set(side * 0.79, 0.90, -0.50 + (side === 1 ? 0.60 : 0));
      this.group.add(fsw);

      // Rear side window
      const rswShape = new THREE.Shape();
      rswShape.moveTo(0, 0);
      rswShape.lineTo(0.65, 0);
      rswShape.lineTo(0.55, 0.42);
      rswShape.lineTo(0.05, 0.42);
      rswShape.closePath();

      const rswGeo = new THREE.ShapeGeometry(rswShape);
      const rsw = new THREE.Mesh(rswGeo, this.glassMat);
      rsw.rotation.y = side * (-Math.PI / 2);
      rsw.position.set(side * 0.79, 0.90, 0.15 + (side === 1 ? 0.65 : 0));
      this.group.add(rsw);
    }
  }

  /* ============================================================
   *  WHEELS — 4 wheels with pivots for steering
   * ============================================================ */
  _buildWheels() {
    const wheelRadius = 0.30;
    const wheelWidth  = 0.20;
    const rimRadius   = 0.20;
    const rimWidth    = 0.04;

    const positions = [
      { x: -0.75, z: -1.30, name: 'fl' },  // front-left
      { x:  0.75, z: -1.30, name: 'fr' },  // front-right
      { x: -0.75, z:  1.30, name: 'rl' },  // rear-left
      { x:  0.75, z:  1.30, name: 'rr' },  // rear-right
    ];

    for (const pos of positions) {
      // Pivot (for steering on front wheels)
      const pivot = new THREE.Group();
      pivot.position.set(pos.x, wheelRadius, pos.z);
      this.group.add(pivot);

      // Tire
      const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 20);
      tireGeo.rotateZ(Math.PI / 2);  // align axle along X
      const tire = new THREE.Mesh(tireGeo, this.wheelMat);
      pivot.add(tire);

      // Rim (slightly smaller cylinder, centered)
      const rimGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, wheelWidth + rimWidth, 12);
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, this.rimMat);
      pivot.add(rim);

      // Hub cap (small disc on outside)
      for (const s of [-1, 1]) {
        const hubGeo = new THREE.CircleGeometry(0.08, 8);
        const hub = new THREE.Mesh(hubGeo, this.rimMat);
        hub.rotation.y = s * Math.PI / 2;
        hub.position.set(s * (wheelWidth / 2 + 0.01), 0, 0);
        pivot.add(hub);
      }

      // Spoke cross (simple visual detail inside rim)
      const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.02, rimRadius * 1.6, 0.025);
      const spoke1 = new THREE.Mesh(spokeGeo, this.rimMat);
      pivot.add(spoke1);
      const spoke2 = new THREE.Mesh(spokeGeo.clone(), this.rimMat);
      spoke2.rotation.x = Math.PI / 2;
      pivot.add(spoke2);

      this._wheels.push(pivot);
      if (pos.name === 'fl' || pos.name === 'fr') {
        this._frontWheelPivots.push(pivot);
      }
    }
  }

  /* ============================================================
   *  HEADLIGHTS
   * ============================================================ */
  _buildHeadlights() {
    for (const side of [-1, 1]) {
      // Light housing
      const housingGeo = new THREE.BoxGeometry(0.28, 0.14, 0.08);
      const housing = new THREE.Mesh(housingGeo, this.chromeMat);
      housing.position.set(side * 0.58, 0.62, -2.28);
      this.group.add(housing);

      // Light lens
      const lensGeo = new THREE.CircleGeometry(0.08, 12);
      const lens = new THREE.Mesh(lensGeo, this.headlightMat);
      lens.position.set(side * 0.58, 0.62, -2.33);
      this.group.add(lens);

      // Point light for illumination
      const light = new THREE.PointLight(0xffffee, 0.3, 8);
      light.position.set(side * 0.58, 0.62, -2.40);
      this.group.add(light);
    }
  }

  /* ============================================================
   *  TAILLIGHTS
   * ============================================================ */
  _buildTaillights() {
    for (const side of [-1, 1]) {
      const tlGeo = new THREE.BoxGeometry(0.24, 0.12, 0.06);
      const tl = new THREE.Mesh(tlGeo, this.taillightMat);
      tl.position.set(side * 0.62, 0.62, 2.28);
      this.group.add(tl);
      this._taillightMeshes.push(tl);

      // Small point light
      const tlLight = new THREE.PointLight(0xff0000, 0.1, 4);
      tlLight.position.set(side * 0.62, 0.62, 2.35);
      this.group.add(tlLight);
      this._taillightMeshes.push(tlLight);  // store light too for brake toggle
    }
  }

  /* ============================================================
   *  BUMPERS
   * ============================================================ */
  _buildBumpers() {
    // Front bumper
    const fbShape = new THREE.Shape();
    fbShape.moveTo(-0.88, 0);
    fbShape.lineTo( 0.88, 0);
    fbShape.lineTo( 0.82, 0.12);
    fbShape.lineTo(-0.82, 0.12);
    fbShape.closePath();

    const fbGeo = new THREE.ExtrudeGeometry(fbShape, {
      depth: 0.10, bevelEnabled: true,
      bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1,
    });
    const fb = new THREE.Mesh(fbGeo, this.chromeMat);
    fb.position.set(0, 0.30, -2.30);
    this.group.add(fb);

    // Rear bumper
    const rbGeo = new THREE.ExtrudeGeometry(fbShape, {
      depth: 0.10, bevelEnabled: true,
      bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1,
    });
    const rb = new THREE.Mesh(rbGeo, this.chromeMat);
    rb.rotation.y = Math.PI;
    rb.position.set(0, 0.30, 2.35);
    this.group.add(rb);

    // License plate area (rear)
    const lpGeo = new THREE.BoxGeometry(0.40, 0.12, 0.01);
    const lpMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.5 });
    const lp = new THREE.Mesh(lpGeo, lpMat);
    lp.position.set(0, 0.50, 2.30);
    this.group.add(lp);
  }

  /* ==============================================================
   *  PUBLIC API
   * ============================================================== */

  /** Returns the Three.js group containing the entire car model. */
  getMesh() {
    return this.group;
  }

  /**
   * Rotate all 4 wheels based on forward speed.
   * @param {number} speedMps — current speed in m/s (positive = forward)
   * @param {number} dt — delta time in seconds
   */
  setWheelSpin(speedMps, dt) {
    const wheelRadius = 0.30;
    const angularVel = speedMps / wheelRadius;  // rad/s
    const delta = angularVel * dt;
    for (const pivot of this._wheels) {
      // Wheels are rotated so axle is along X; spinning is around X.
      // But the tire mesh is the first child — rotate the children around X.
      for (const child of pivot.children) {
        child.rotation.x += delta;
      }
    }
  }

  /**
   * Steer the front wheels.
   * @param {number} angleDeg — steering angle in degrees (positive = right)
   */
  setSteering(angleDeg) {
    const rad = THREE.MathUtils.degToRad(angleDeg);
    for (const pivot of this._frontWheelPivots) {
      pivot.rotation.y = rad;
    }
  }

  /**
   * Toggle brake lights.
   * @param {boolean} active — true = braking (bright), false = idle (dim)
   */
  setBrakeLights(active) {
    for (const obj of this._taillightMeshes) {
      if (obj.isMesh) {
        obj.material.emissiveIntensity = active ? 2.0 : 0.5;
      } else if (obj.isLight) {
        obj.intensity = active ? 0.6 : 0.1;
      }
    }
  }

  /**
   * Compatibility stub — accepts throttle value, no-op for car visuals.
   * @param {number} value — 0-1 throttle
   */
  setThrottle(value) {
    // No-op: car has no afterburner / flame visuals.
  }

  /** Clean up all geometries and materials, remove from scene. */
  dispose() {
    this.group.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat.dispose();
      }
    });
    this.scene.remove(this.group);
  }
}
