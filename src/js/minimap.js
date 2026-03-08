/**
 * SKYWAR — Dual Minimap System
 *
 * Two CesiumJS inset viewers:
 *   1. GLOBAL — zoomed-out globe view showing aircraft position on Earth
 *   2. LOCAL  — zoomed-in surface/tactical view (~2 km radius)
 *
 * Both minimaps show the player's current position as a pulsing marker
 * and other players as small dots.
 */

export class MinimapSystem {
  /**
   * @param {Cesium.Viewer} mainViewer — the main CesiumJS viewer (for tileset ref)
   */
  constructor(mainViewer) {
    this._mainViewer = mainViewer;
    this._otherPlayerEntities = {}; // pid -> { global: entity, local: entity }

    // Build DOM
    this._container = document.createElement('div');
    this._container.id = 'minimap-container';
    document.body.appendChild(this._container);

    // --- Global minimap ---
    this._globalWrap = this._createMapWrap('GLOBAL', 'minimap-global');
    this._container.appendChild(this._globalWrap);
    this._globalViewer = this._createInsetViewer('minimap-global-cesium', false);

    // --- Local minimap ---
    this._localWrap = this._createMapWrap('TACTICAL', 'minimap-local');
    this._container.appendChild(this._localWrap);
    this._localViewer = this._createInsetViewer('minimap-local-cesium', true);

    // Player marker entities
    this._globalMarker = this._addPlayerMarker(this._globalViewer, 12);
    this._localMarker = this._addPlayerMarker(this._localViewer, 10);

    // Heading indicator for local map (direction line)
    this._headingLine = this._localViewer.entities.add({
      polyline: {
        positions: new Cesium.CallbackProperty(() => this._headingLinePositions, false),
        width: 2,
        material: new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString('#00e5ff').withAlpha(0.8)),
        clampToGround: false,
      },
    });
    this._headingLinePositions = [];
  }

  /**
   * Create a wrapper div with a label and a Cesium container inside.
   */
  _createMapWrap(label, id) {
    const wrap = document.createElement('div');
    wrap.className = 'minimap-wrap';

    const lbl = document.createElement('div');
    lbl.className = 'minimap-label';
    lbl.textContent = label;
    wrap.appendChild(lbl);

    const cesiumDiv = document.createElement('div');
    cesiumDiv.id = `${id}-cesium`;
    cesiumDiv.className = 'minimap-cesium';
    wrap.appendChild(cesiumDiv);

    return wrap;
  }

  /**
   * Create a lightweight Cesium inset viewer (no UI, no interactions).
   */
  _createInsetViewer(containerId, withTerrain) {
    const options = {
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
      shouldAnimate: false,
      msaaSamples: 1,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
    };

    if (withTerrain) {
      options.terrain = Cesium.Terrain.fromWorldTerrain();
    }

    const viewer = new Cesium.Viewer(containerId, options);

    // Disable all interaction
    viewer.scene.screenSpaceCameraController.enableInputs = false;
    viewer.cesiumWidget.creditContainer.style.display = 'none';

    // Minimal rendering
    viewer.scene.globe.enableLighting = false;
    viewer.scene.fog.enabled = false;
    viewer.scene.skyAtmosphere.show = false;

    return viewer;
  }

  /**
   * Add a pulsing player marker as a point entity.
   */
  _addPlayerMarker(viewer, size) {
    return viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(0, 0, 0),
      point: {
        pixelSize: size,
        color: Cesium.Color.fromCssColorString('#00e5ff'),
        outlineColor: Cesium.Color.fromCssColorString('#00e5ff').withAlpha(0.4),
        outlineWidth: 3,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: Cesium.HeightReference.NONE,
      },
    });
  }

  /**
   * Update both minimaps with current aircraft state.
   * @param {{ lat: number, lon: number, alt: number, heading: number }} state
   */
  update(state) {
    const { lat, lon, alt, heading } = state;
    const pos = Cesium.Cartesian3.fromDegrees(lon, lat, alt);

    // Update marker positions
    this._globalMarker.position = pos;
    this._localMarker.position = pos;

    // Heading line: from aircraft to 500m ahead
    const headingRad = Cesium.Math.toRadians(heading);
    const aheadLat = lat + (500 / 6371000) * (180 / Math.PI) * Math.cos(headingRad);
    const aheadLon = lon + (500 / 6371000) * (180 / Math.PI) * Math.sin(headingRad) / Math.cos(lat * Math.PI / 180);
    this._headingLinePositions = [
      Cesium.Cartesian3.fromDegrees(lon, lat, alt),
      Cesium.Cartesian3.fromDegrees(aheadLon, aheadLat, alt),
    ];

    // --- Global view: look at position from high altitude ---
    this._globalViewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, 20000000), // 20,000 km
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
    });
    this._globalViewer.scene.requestRender();

    // --- Local/tactical view: top-down from 2 km above ---
    this._localViewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt + 2000),
      orientation: {
        heading: Cesium.Math.toRadians(heading),
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
    });
    this._localViewer.scene.requestRender();
  }

  /**
   * Update other players' positions on both minimaps.
   * @param {Object} players — { playerId: { lat, lon, alt, ... } }
   * @param {string} myId — local player's ID
   */
  updateOtherPlayers(players, myId) {
    const activePids = new Set();

    for (const [pid, p] of Object.entries(players)) {
      if (pid === myId) continue;
      activePids.add(pid);

      const pos = Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.alt);

      if (!this._otherPlayerEntities[pid]) {
        // Add dots for this player on both maps
        this._otherPlayerEntities[pid] = {
          global: this._globalViewer.entities.add({
            position: pos,
            point: {
              pixelSize: 6,
              color: Cesium.Color.fromCssColorString('#ff2d55'),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          }),
          local: this._localViewer.entities.add({
            position: pos,
            point: {
              pixelSize: 8,
              color: Cesium.Color.fromCssColorString('#ff2d55'),
              outlineColor: Cesium.Color.fromCssColorString('#ff2d55').withAlpha(0.3),
              outlineWidth: 2,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          }),
        };
      } else {
        this._otherPlayerEntities[pid].global.position = pos;
        this._otherPlayerEntities[pid].local.position = pos;
      }
    }

    // Remove entities for players that left
    for (const pid of Object.keys(this._otherPlayerEntities)) {
      if (!activePids.has(pid)) {
        this._globalViewer.entities.remove(this._otherPlayerEntities[pid].global);
        this._localViewer.entities.remove(this._otherPlayerEntities[pid].local);
        delete this._otherPlayerEntities[pid];
      }
    }
  }

  destroy() {
    this._globalViewer.destroy();
    this._localViewer.destroy();
    if (this._container.parentNode) {
      this._container.parentNode.removeChild(this._container);
    }
  }
}
