import {
  ConstellationParams, SatelliteOrbit, GroundStation, CoveragePoint, RouteResult
} from './types';
import { buildWalkerConstellation, subSatellitePoint } from './orbit/orbitalMechanics';
import { generateGlobalSampleGrid, computeCoverage } from './coverage/coverageAnalysis';
import {
  countVisibleSatellites, findNearestNextPass, formatDuration
} from './groundstation/groundStation';
import {
  computeInterSatelliteLinks, countConnectedComponents,
  findShortestPath, findProximityPairs
} from './network/interSatelliteLinks';
import { SceneRenderer, RenderLayers } from './render/SceneRenderer';

class SatelliteSandbox {
  params: ConstellationParams;
  satellites: SatelliteOrbit[] = [];
  groundStations: GroundStation[] = [];
  coverageGrid: CoveragePoint[];

  simTime: number = 0;
  timeScale: number = 1;
  paused: boolean = false;

  linkThresholdKm: number = 4000;
  proximityThresholdKm: number = 50;
  selectedGSId: number | null = null;
  routeResult: RouteResult | null = null;
  routeFromId: number = 0;
  routeToId: number = 36;

  layers: RenderLayers = { orbits: true, subpoints: true, footprints: true, links: true };

  renderer: SceneRenderer;
  container: HTMLElement;

  lastFrameTime: number = 0;
  lastCoverageUpdate: number = 0;
  lastLinkUpdate: number = 0;
  lastPassUpdate: number = 0;

  gsIdCounter: number = 0;

  constructor(containerId: string) {
    this.container = document.getElementById(containerId)!;

    this.params = {
      numPlanes: 6,
      satsPerPlane: 12,
      altitudeKm: 550,
      inclinationDeg: 53,
      minElevationDeg: 10,
    };

    this.renderer = new SceneRenderer(this.container, this.params);
    this.coverageGrid = generateGlobalSampleGrid(4, 4);
    this.rebuildConstellation();
    this.addDefaultGroundStations();
    this.setupUI();
    this.animate();
  }

  rebuildConstellation(): void {
    this.satellites = buildWalkerConstellation(this.params);
    this.renderer.buildConstellation(this.satellites);
    this.routeResult = null;
    this.renderer.highlightRoute(this.satellites, null, 0);
    document.getElementById('totalSats')!.textContent = String(this.satellites.length);
    const toInput = document.getElementById('routeTo') as HTMLInputElement;
    toInput.max = String(this.satellites.length - 1);
    const fromInput = document.getElementById('routeFrom') as HTMLInputElement;
    fromInput.max = String(this.satellites.length - 1);
    this.routeToId = Math.min(this.routeToId, this.satellites.length - 1);
    this.routeFromId = Math.min(this.routeFromId, this.satellites.length - 1);
    toInput.value = String(this.routeToId);
    fromInput.value = String(this.routeFromId);
  }

  addDefaultGroundStations(): void {
    const defaults = [
      { name: '北京站', lat: 39.90, lon: 116.40 },
      { name: '纽约站', lat: 40.71, lon: -74.01 },
      { name: '伦敦站', lat: 51.51, lon: -0.13 },
      { name: '悉尼站', lat: -33.87, lon: 151.21 },
    ];
    for (const d of defaults) {
      this.addGroundStation(d.name, d.lat, d.lon);
    }
  }

  addGroundStation(name: string, latDeg: number, lonDeg: number): GroundStation {
    const gs: GroundStation = {
      id: this.gsIdCounter++,
      name: name || `GS-${this.gsIdCounter}`,
      latDeg,
      lonDeg,
      heightKm: 0,
    };
    this.groundStations.push(gs);
    this.renderer.addGroundStation(gs);
    this.updateGroundStationList();
    return gs;
  }

  removeGroundStation(id: number): void {
    this.groundStations = this.groundStations.filter(g => g.id !== id);
    this.renderer.removeGroundStation(id);
    if (this.selectedGSId === id) this.selectedGSId = null;
    this.updateGroundStationList();
  }

  selectGroundStation(id: number | null): void {
    this.selectedGSId = id;
    this.renderer.highlightGroundStation(id);
    this.updateGroundStationList();
  }

  updateGroundStationList(): void {
    const listEl = document.getElementById('groundStationList')!;
    listEl.innerHTML = '';
    for (const gs of this.groundStations) {
      const item = document.createElement('div');
      item.className = 'gs-item' + (this.selectedGSId === gs.id ? ' selected' : '');
      item.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span><b>${gs.name}</b></span>
          <span style="color:#f55;cursor:pointer;padding:2px 6px" data-del="${gs.id}">×</span>
        </div>
        <div style="font-size:10px;color:#707090;margin-top:2px">
          ${gs.latDeg.toFixed(1)}°, ${gs.lonDeg.toFixed(1)}°
        </div>
      `;
      item.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.dataset.del !== undefined) {
          e.stopPropagation();
          this.removeGroundStation(parseInt(target.dataset.del));
        } else {
          this.selectGroundStation(gs.id);
        }
      });
      listEl.appendChild(item);
    }
  }

  setupUI(): void {
    document.getElementById('rebuildConstellation')!.addEventListener('click', () => {
      this.params.numPlanes = parseInt((document.getElementById('numPlanes') as HTMLInputElement).value) || 6;
      this.params.satsPerPlane = parseInt((document.getElementById('satsPerPlane') as HTMLInputElement).value) || 12;
      this.params.altitudeKm = parseFloat((document.getElementById('altitude') as HTMLInputElement).value) || 550;
      this.params.inclinationDeg = parseFloat((document.getElementById('inclination') as HTMLInputElement).value) || 53;
      this.params.minElevationDeg = parseFloat((document.getElementById('minElevation') as HTMLInputElement).value) || 10;
      this.coverageGrid = generateGlobalSampleGrid(4, 4);
      this.rebuildConstellation();
    });

    const setSpeed = (scale: number, btnId: string) => {
      this.timeScale = scale;
      this.paused = scale === 0;
      document.querySelectorAll('[id^="speed-"]').forEach(b => b.classList.remove('active'));
      document.getElementById(btnId)!.classList.add('active');
    };
    document.getElementById('speed-pause')!.addEventListener('click', () => setSpeed(0, 'speed-pause'));
    document.getElementById('speed-1x')!.addEventListener('click', () => setSpeed(1, 'speed-1x'));
    document.getElementById('speed-60x')!.addEventListener('click', () => setSpeed(60, 'speed-60x'));
    document.getElementById('speed-600x')!.addEventListener('click', () => setSpeed(600, 'speed-600x'));

    document.getElementById('addGroundStation')!.addEventListener('click', () => {
      const name = (document.getElementById('gsName') as HTMLInputElement).value.trim();
      const lat = parseFloat((document.getElementById('gsLat') as HTMLInputElement).value);
      const lon = parseFloat((document.getElementById('gsLon') as HTMLInputElement).value);
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        this.addGroundStation(name, lat, lon);
        (document.getElementById('gsName') as HTMLInputElement).value = '';
      }
    });

    const proxSlider = document.getElementById('proxSlider') as HTMLInputElement;
    proxSlider.addEventListener('input', () => {
      this.proximityThresholdKm = parseInt(proxSlider.value);
      document.getElementById('proxThreshold')!.textContent = String(this.proximityThresholdKm);
    });

    const linkSlider = document.getElementById('linkSlider') as HTMLInputElement;
    linkSlider.addEventListener('input', () => {
      this.linkThresholdKm = parseInt(linkSlider.value);
      document.getElementById('linkThreshold')!.textContent = String(this.linkThresholdKm);
    });

    document.querySelectorAll('[data-toggle]').forEach(toggleEl => {
      toggleEl.addEventListener('click', () => {
        const key = toggleEl.getAttribute('data-toggle') as keyof RenderLayers;
        this.layers[key] = !this.layers[key];
        toggleEl.classList.toggle('on', this.layers[key]);
        this.renderer.setLayerVisibility(this.layers);
      });
    });

    document.getElementById('findRoute')!.addEventListener('click', () => {
      this.routeFromId = parseInt((document.getElementById('routeFrom') as HTMLInputElement).value) || 0;
      this.routeToId = parseInt((document.getElementById('routeTo') as HTMLInputElement).value) || 0;
      this.routeFromId = Math.max(0, Math.min(this.satellites.length - 1, this.routeFromId));
      this.routeToId = Math.max(0, Math.min(this.satellites.length - 1, this.routeToId));
    });
  }

  updateCoverageStats(): void {
    const result = computeCoverage(
      this.satellites,
      this.simTime,
      this.params.minElevationDeg,
      this.coverageGrid
    );
    document.getElementById('coverageRate')!.textContent = (result.coverageRate * 100).toFixed(2) + '%';
    document.getElementById('avgCoverage')!.textContent = result.avgCoverage.toFixed(2) + 'x';
    document.getElementById('maxCoverage')!.textContent = result.maxCoverage + 'x';
    document.getElementById('coveredPoints')!.textContent =
      `${result.coveredPoints}/${result.totalPoints}`;
    this.renderer.updateCoverageGrid(result.points);
  }

  updateLinksAndRouting(): void {
    const links = computeInterSatelliteLinks(this.satellites, this.simTime, this.linkThresholdKm);
    this.renderer.updateLinks(this.satellites, links, this.simTime);

    document.getElementById('linkCount')!.textContent = String(links.length);
    document.getElementById('ccCount')!.textContent = String(countConnectedComponents(this.satellites, links));

    this.routeResult = findShortestPath(this.satellites, links, this.routeFromId, this.routeToId, this.simTime);
    if (this.routeResult.found) {
      document.getElementById('hopCount')!.textContent = String(this.routeResult.hops.length - 1);
      document.getElementById('pathDist')!.textContent = this.routeResult.totalDistanceKm.toFixed(0) + ' km';
      document.getElementById('routeDisplay')!.innerHTML =
        this.routeResult.hops.map(h => `<span class="hop">S${h}</span>`).join(' → ');
      this.renderer.highlightRoute(this.satellites, this.routeResult, this.simTime);
    } else {
      document.getElementById('hopCount')!.textContent = '∞';
      document.getElementById('pathDist')!.textContent = '无路径';
      document.getElementById('routeDisplay')!.textContent = '两颗卫星之间无连通路径';
      this.renderer.highlightRoute(this.satellites, null, this.simTime);
    }
  }

  updateGroundStationPasses(): void {
    if (this.selectedGSId === null) {
      document.getElementById('selGsName')!.textContent = '-';
      document.getElementById('nextPass')!.textContent = '-';
      document.getElementById('passDuration')!.textContent = '-';
      document.getElementById('maxElev')!.textContent = '-';
      document.getElementById('visibleSats')!.textContent = '0';
      return;
    }
    const gs = this.groundStations.find(g => g.id === this.selectedGSId);
    if (!gs) return;

    document.getElementById('selGsName')!.textContent = gs.name;

    const visible = countVisibleSatellites(this.satellites, gs, this.simTime, this.params.minElevationDeg);
    document.getElementById('visibleSats')!.textContent = String(visible);

    const pass = findNearestNextPass(this.satellites, gs, this.simTime, this.params.minElevationDeg, 14400);
    if (pass) {
      const waitSec = Math.max(0, pass.aosTime - this.simTime);
      document.getElementById('nextPass')!.textContent =
        waitSec < 1 ? '正在过境' : `${formatDuration(waitSec)}后 (S${pass.satelliteId})`;
      document.getElementById('passDuration')!.textContent =
        formatDuration(pass.losTime - pass.aosTime);
      document.getElementById('maxElev')!.textContent = pass.maxElevationDeg.toFixed(1) + '°';
    } else {
      document.getElementById('nextPass')!.textContent = '窗口内无过境';
      document.getElementById('passDuration')!.textContent = '-';
      document.getElementById('maxElev')!.textContent = '-';
    }
  }

  animate = (): void => {
    requestAnimationFrame(this.animate);
    const now = performance.now();
    if (this.lastFrameTime > 0) {
      const dtReal = (now - this.lastFrameTime) / 1000;
      if (!this.paused) {
        this.simTime += dtReal * this.timeScale;
      }
    }
    this.lastFrameTime = now;

    document.getElementById('simTime')!.textContent = 'T+' + formatDuration(this.simTime);

    const subpoints = this.satellites.map(s => subSatellitePoint(s, this.simTime));
    this.renderer.updateSatellitePositions(this.satellites, this.simTime);
    this.renderer.updateSubpoints(this.satellites, this.simTime, subpoints);

    const proxPairs = findProximityPairs(this.satellites, this.simTime, this.proximityThresholdKm);
    this.renderer.updateProximityHighlights(this.satellites, proxPairs, this.simTime);
    document.getElementById('proxPairs')!.textContent = String(proxPairs.length);

    if (this.layers.footprints && now - this.lastCoverageUpdate > 400) {
      this.renderer.updateFootprints(this.satellites, this.simTime, this.params.minElevationDeg);
      this.lastCoverageUpdate = now;
    }

    if (now - this.lastLinkUpdate > 500) {
      this.updateLinksAndRouting();
      this.lastLinkUpdate = now;
    }

    if (this.routeResult && this.routeResult.found) {
      this.renderer.updateRoutePosition(this.satellites, this.routeResult, this.simTime);
    }

    if (now - this.lastCoverageUpdate > 1500) {
      this.updateCoverageStats();
      this.lastCoverageUpdate = now;
    }

    if (now - this.lastPassUpdate > 300) {
      this.updateGroundStationPasses();
      this.lastPassUpdate = now;
    }

    this.renderer.render();
  };
}

window.addEventListener('DOMContentLoaded', () => {
  new SatelliteSandbox('canvas-container');
});
