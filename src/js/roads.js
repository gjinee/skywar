// roads.js — OpenStreetMap road network module for CesiumJS driving simulator

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_R = 6371000;
const CELL_SIZE = 50;
const MAX_SNAP_DIST = 30;

// Scratch variables to minimize GC
let _sx = 0, _sy = 0;
let _ax = 0, _ay = 0, _bx = 0, _by = 0;
let _abx = 0, _aby = 0, _apx = 0, _apy = 0;
let _t = 0, _cx = 0, _cy = 0, _dx = 0, _dy = 0, _dist = 0;
let _cellX = 0, _cellY = 0;
let _minDist = 0, _minIdx = -1, _minCx = 0, _minCy = 0;
let _cosCenter = 1;

class RoadNetwork {
    constructor() {
        this._segments = [];
        this._grid = new Map();
        this._centerLat = 0;
        this._centerLon = 0;
        this._radius = 0;
        this._loaded = false;
        this._fetching = false;
    }

    async fetchRoads(lat, lon, radiusMeters = 2000) {
        if (this._fetching) return;
        this._fetching = true;

        this._centerLat = lat;
        this._centerLon = lon;
        this._radius = radiusMeters;
        _cosCenter = Math.cos(lat * DEG2RAD);

        const dLat = (radiusMeters / EARTH_R) * RAD2DEG;
        const dLon = (radiusMeters / (EARTH_R * _cosCenter)) * RAD2DEG;

        const south = lat - dLat;
        const north = lat + dLat;
        const west = lon - dLon;
        const east = lon + dLon;

        const query = `[out:json][timeout:10];
way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]
  (${south},${west},${north},${east});
out geom;`;

        try {
            const resp = await fetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: 'data=' + encodeURIComponent(query)
            });

            if (!resp.ok) {
                this._fetching = false;
                return;
            }

            const data = await resp.json();
            this._buildSegments(data);
            this._buildGrid();
            this._loaded = true;
        } catch (e) {
            console.warn('RoadNetwork fetch failed:', e);
        }

        this._fetching = false;
    }

    isLoaded() {
        return this._loaded;
    }

    getCenter() {
        return { lat: this._centerLat, lon: this._centerLon };
    }

    needsRefetch(lat, lon, margin = 400) {
        if (!this._loaded) return true;
        _sx = (lon - this._centerLon) * DEG2RAD * EARTH_R * _cosCenter;
        _sy = (lat - this._centerLat) * DEG2RAD * EARTH_R;
        const threshold = this._radius - margin;
        return (Math.abs(_sx) > threshold || Math.abs(_sy) > threshold);
    }

    snapToRoad(lat, lon) {
        if (!this._loaded || this._segments.length === 0) return null;

        // Convert to local meters
        _sx = (lon - this._centerLon) * DEG2RAD * EARTH_R * _cosCenter;
        _sy = (lat - this._centerLat) * DEG2RAD * EARTH_R;

        _cellX = Math.floor(_sx / CELL_SIZE);
        _cellY = Math.floor(_sy / CELL_SIZE);

        _minDist = Infinity;
        _minIdx = -1;
        _minCx = 0;
        _minCy = 0;

        // Check 9 neighboring cells
        for (let gi = _cellX - 1; gi <= _cellX + 1; gi++) {
            for (let gj = _cellY - 1; gj <= _cellY + 1; gj++) {
                const key = gi + ',' + gj;
                const indices = this._grid.get(key);
                if (!indices) continue;

                for (let k = 0; k < indices.length; k++) {
                    const idx = indices[k];
                    const seg = this._segments[idx];

                    _ax = seg.mx1;
                    _ay = seg.my1;
                    _bx = seg.mx2;
                    _by = seg.my2;

                    _abx = _bx - _ax;
                    _aby = _by - _ay;
                    _apx = _sx - _ax;
                    _apy = _sy - _ay;

                    const dot_ab_ab = _abx * _abx + _aby * _aby;
                    if (dot_ab_ab < 1e-10) {
                        _cx = _ax;
                        _cy = _ay;
                    } else {
                        _t = (_apx * _abx + _apy * _aby) / dot_ab_ab;
                        if (_t < 0) _t = 0;
                        else if (_t > 1) _t = 1;
                        _cx = _ax + _t * _abx;
                        _cy = _ay + _t * _aby;
                    }

                    _dx = _sx - _cx;
                    _dy = _sy - _cy;
                    _dist = Math.sqrt(_dx * _dx + _dy * _dy);

                    if (_dist < _minDist) {
                        _minDist = _dist;
                        _minIdx = idx;
                        _minCx = _cx;
                        _minCy = _cy;
                    }
                }
            }
        }

        if (_minIdx < 0 || _minDist > MAX_SNAP_DIST) return null;

        const snapLat = this._centerLat + (_minCy / EARTH_R) * RAD2DEG;
        const snapLon = this._centerLon + (_minCx / (EARTH_R * _cosCenter)) * RAD2DEG;

        return {
            lat: snapLat,
            lon: snapLon,
            heading: this._segments[_minIdx].heading,
            distance: _minDist,
            segmentIndex: _minIdx
        };
    }

    getRoadHeading(lat, lon) {
        const snap = this.snapToRoad(lat, lon);
        return snap ? snap.heading : null;
    }

    // --- Internal ---

    _buildSegments(data) {
        this._segments = [];
        _cosCenter = Math.cos(this._centerLat * DEG2RAD);

        const elements = data.elements;
        if (!elements) return;

        for (let i = 0; i < elements.length; i++) {
            const el = elements[i];
            if (el.type !== 'way' || !el.geometry) continue;

            const geom = el.geometry;
            for (let j = 0; j < geom.length - 1; j++) {
                const p1 = geom[j];
                const p2 = geom[j + 1];

                const my1 = (p1.lat - this._centerLat) * DEG2RAD * EARTH_R;
                const mx1 = (p1.lon - this._centerLon) * DEG2RAD * EARTH_R * _cosCenter;
                const my2 = (p2.lat - this._centerLat) * DEG2RAD * EARTH_R;
                const mx2 = (p2.lon - this._centerLon) * DEG2RAD * EARTH_R * _cosCenter;

                const dE = mx2 - mx1;
                const dN = my2 - my1;
                const len = Math.sqrt(dE * dE + dN * dN);
                const heading = Math.atan2(dE, dN);

                this._segments.push({
                    lat1: p1.lat, lon1: p1.lon,
                    lat2: p2.lat, lon2: p2.lon,
                    mx1: mx1, my1: my1,
                    mx2: mx2, my2: my2,
                    heading: heading,
                    length: len
                });
            }
        }
    }

    _buildGrid() {
        this._grid = new Map();

        for (let i = 0; i < this._segments.length; i++) {
            const seg = this._segments[i];

            // Add segment to cells for both start and end points
            const cx1 = Math.floor(seg.mx1 / CELL_SIZE);
            const cy1 = Math.floor(seg.my1 / CELL_SIZE);
            const cx2 = Math.floor(seg.mx2 / CELL_SIZE);
            const cy2 = Math.floor(seg.my2 / CELL_SIZE);

            this._addToCell(cx1, cy1, i);
            if (cx2 !== cx1 || cy2 !== cy1) {
                this._addToCell(cx2, cy2, i);
            }
        }
    }

    _addToCell(cx, cy, idx) {
        const key = cx + ',' + cy;
        let arr = this._grid.get(key);
        if (!arr) {
            arr = [];
            this._grid.set(key, arr);
        }
        arr.push(idx);
    }
}

export { RoadNetwork };
