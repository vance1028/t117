import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  SatelliteOrbit, GroundStation, Link, CoveragePoint, ConstellationParams, RouteResult
} from '../types';
import { generateOrbitPoints, satellitePositionECI } from '../orbit/orbitalMechanics';
import { generateFootprintBoundary } from '../coverage/coverageAnalysis';
import {
  SCALE, EARTH_RENDER_RADIUS, kmToRender, eciVec3ToThree, latLonToThree,
  generateEarthTexture, coverageColor
} from './renderUtils';

export interface RenderLayers {
  orbits: boolean;
  subpoints: boolean;
  footprints: boolean;
  links: boolean;
}

export class SceneRenderer {
  container: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;

  earthGroup: THREE.Group;
  satellitesGroup: THREE.Group;
  orbitsGroup: THREE.Group;
  subpointsGroup: THREE.Group;
  footprintsGroup: THREE.Group;
  linksGroup: THREE.Group;
  groundStationsGroup: THREE.Group;
  routeGroup: THREE.Group;
  coverageGroup: THREE.Group;

  earthMesh: THREE.Mesh;
  atmosphereMesh: THREE.Mesh;

  satelliteMeshes: THREE.Mesh[] = [];
  subpointMeshes: THREE.Mesh[] = [];
  orbitLines: THREE.Line[] = [];
  footprintMeshes: THREE.Line[] = [];
  linkLines: THREE.Line[] = [];
  groundStationMeshes: Map<number, THREE.Group> = new Map();
  routePathMesh: THREE.Line | null = null;
  routeSatHighlight: THREE.Mesh[] = [];

  coveragePoints: THREE.Points | null = null;

  params: ConstellationParams;

  constructor(container: HTMLElement, params: ConstellationParams) {
    this.container = container;
    this.params = params;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05050c);

    const rect = container.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight * 0.7;
    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.001, 1000);
    this.camera.position.set(EARTH_RENDER_RADIUS * 3.5, EARTH_RENDER_RADIUS * 2, EARTH_RENDER_RADIUS * 3.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = EARTH_RENDER_RADIUS * 1.1;
    this.controls.maxDistance = EARTH_RENDER_RADIUS * 20;

    this.earthGroup = new THREE.Group();
    this.scene.add(this.earthGroup);
    this.satellitesGroup = new THREE.Group();
    this.scene.add(this.satellitesGroup);
    this.orbitsGroup = new THREE.Group();
    this.scene.add(this.orbitsGroup);
    this.subpointsGroup = new THREE.Group();
    this.scene.add(this.subpointsGroup);
    this.footprintsGroup = new THREE.Group();
    this.scene.add(this.footprintsGroup);
    this.linksGroup = new THREE.Group();
    this.scene.add(this.linksGroup);
    this.groundStationsGroup = new THREE.Group();
    this.scene.add(this.groundStationsGroup);
    this.routeGroup = new THREE.Group();
    this.scene.add(this.routeGroup);
    this.coverageGroup = new THREE.Group();
    this.scene.add(this.coverageGroup);

    this.setupLights();
    this.earthMesh = this.createEarth();
    this.atmosphereMesh = this.createAtmosphere();
    this.createStarfield();

    window.addEventListener('resize', this.onResize);
  }

  setupLights(): void {
    const ambient = new THREE.AmbientLight(0x404060, 0.6);
    this.scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(100, 50, 80);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x6688aa, 0.4);
    fill.position.set(-50, -30, -60);
    this.scene.add(fill);
  }

  createEarth(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(EARTH_RENDER_RADIUS, 96, 96);
    const mat = new THREE.MeshPhongMaterial({
      map: generateEarthTexture(),
      specular: new THREE.Color(0x223355),
      shininess: 8,
    });
    const mesh = new THREE.Mesh(geo, mat);
    this.earthGroup.add(mesh);
    return mesh;
  }

  createAtmosphere(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(EARTH_RENDER_RADIUS * 1.015, 96, 96);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x4488ff,
      transparent: true,
      opacity: 0.08,
      side: THREE.FrontSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    this.earthGroup.add(mesh);
    return mesh;
  }

  createStarfield(): void {
    const n = 2500;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = EARTH_RENDER_RADIUS * 80;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.02, sizeAttenuation: false });
    const stars = new THREE.Points(geo, mat);
    this.scene.add(stars);
  }

  buildConstellation(satellites: SatelliteOrbit[]): void {
    this.clearConstellation();
    const planeColors = [
      0xff6b6b, 0x4ecdc4, 0xffe66d, 0xa29bfe, 0xfd79a8, 0x68b984,
      0x54a0ff, 0xff9ff3, 0xfeca57, 0x48dbfb, 0xff6b6b, 0x1dd1a1
    ];

    for (let i = 0; i < satellites.length; i++) {
      const sat = satellites[i];
      const color = planeColors[sat.planeIndex % planeColors.length];

      const satGeo = new THREE.SphereGeometry(kmToRender(12), 12, 12);
      const satMat = new THREE.MeshBasicMaterial({ color });
      const satMesh = new THREE.Mesh(satGeo, satMat);
      satMesh.userData.satId = sat.id;
      this.satellitesGroup.add(satMesh);
      this.satelliteMeshes.push(satMesh);

      const spGeo = new THREE.CircleGeometry(kmToRender(80), 16);
      const spMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 });
      const spMesh = new THREE.Mesh(spGeo, spMat);
      this.subpointsGroup.add(spMesh);
      this.subpointMeshes.push(spMesh);

      const orbitPoints = generateOrbitPoints(sat, 180);
      const threePoints = orbitPoints.map(p => eciVec3ToThree(p));
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(threePoints);
      const orbitMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 });
      const orbitLine = new THREE.Line(orbitGeo, orbitMat);
      this.orbitsGroup.add(orbitLine);
      this.orbitLines.push(orbitLine);
    }
  }

  clearConstellation(): void {
    for (const m of this.satelliteMeshes) this.satellitesGroup.remove(m);
    for (const m of this.subpointMeshes) this.subpointsGroup.remove(m);
    for (const l of this.orbitLines) this.orbitsGroup.remove(l);
    for (const l of this.footprintMeshes) this.footprintsGroup.remove(l);
    this.satelliteMeshes = [];
    this.subpointMeshes = [];
    this.orbitLines = [];
    this.footprintMeshes = [];
  }

  updateSatellitePositions(satellites: SatelliteOrbit[], timeSec: number): void {
    for (let i = 0; i < satellites.length; i++) {
      const pos = satellitePositionECI(satellites[i], timeSec);
      const threePos = eciVec3ToThree(pos);
      if (this.satelliteMeshes[i]) {
        this.satelliteMeshes[i].position.copy(threePos);
      }
    }
  }

  updateSubpoints(satellites: SatelliteOrbit[], timeSec: number, subpoints: { lat: number; lon: number }[]): void {
    for (let i = 0; i < subpoints.length; i++) {
      const sp = subpoints[i];
      if (this.subpointMeshes[i]) {
        const threePos = latLonToThree(sp.lat, sp.lon, 6371.01);
        this.subpointMeshes[i].position.copy(threePos);
        this.subpointMeshes[i].lookAt(0, 0, 0);
      }
    }
  }

  updateFootprints(satellites: SatelliteOrbit[], timeSec: number, minElevDeg: number): void {
    for (const l of this.footprintMeshes) this.footprintsGroup.remove(l);
    this.footprintMeshes = [];
    const planeColors = [
      0xff6b6b, 0x4ecdc4, 0xffe66d, 0xa29bfe, 0xfd79a8, 0x68b984
    ];
    const skip = Math.max(1, Math.floor(satellites.length / 24));
    for (let i = 0; i < satellites.length; i += skip) {
      const boundary = generateFootprintBoundary(satellites[i], timeSec, minElevDeg, 48);
      const threePoints = boundary.map(p => latLonToThree(p.lat, p.lon, 6371.05));
      const color = planeColors[satellites[i].planeIndex % planeColors.length];
      const geo = new THREE.BufferGeometry().setFromPoints(threePoints);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 });
      const line = new THREE.Line(geo, mat);
      this.footprintsGroup.add(line);
      this.footprintMeshes.push(line);
    }
  }

  updateCoverageGrid(grid: CoveragePoint[]): void {
    if (this.coveragePoints) {
      this.coverageGroup.remove(this.coveragePoints);
      this.coveragePoints.geometry.dispose();
      (this.coveragePoints.material as THREE.Material).dispose();
    }
    const positions = new Float32Array(grid.length * 3);
    const colors = new Float32Array(grid.length * 3);
    for (let i = 0; i < grid.length; i++) {
      const p = grid[i];
      const pos = latLonToThree(p.latDeg, p.lonDeg, 6371.001);
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const c = coverageColor(p.coverageCount);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: kmToRender(120),
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    this.coveragePoints = new THREE.Points(geo, mat);
    this.coverageGroup.add(this.coveragePoints);
  }

  updateLinks(satellites: SatelliteOrbit[], links: Link[], timeSec: number): void {
    for (const l of this.linkLines) this.linksGroup.remove(l);
    this.linkLines = [];
    for (const link of links) {
      const posA = satellitePositionECI(satellites[link.from], timeSec);
      const posB = satellitePositionECI(satellites[link.to], timeSec);
      const pA = eciVec3ToThree(posA);
      const pB = eciVec3ToThree(posB);
      const geo = new THREE.BufferGeometry().setFromPoints([pA, pB]);
      const mat = new THREE.LineBasicMaterial({ color: 0x66ffff, transparent: true, opacity: 0.45 });
      const line = new THREE.Line(geo, mat);
      this.linksGroup.add(line);
      this.linkLines.push(line);
    }
  }

  updateProximityHighlights(satellites: SatelliteOrbit[], pairs: [number, number][], timeSec: number): void {
    for (let i = 0; i < this.satelliteMeshes.length; i++) {
      const mat = this.satelliteMeshes[i].material as THREE.MeshBasicMaterial;
      const sat = satellites[i];
      const planeColors = [0xff6b6b, 0x4ecdc4, 0xffe66d, 0xa29bfe, 0xfd79a8, 0x68b984];
      mat.color.setHex(planeColors[sat.planeIndex % planeColors.length]);
      this.satelliteMeshes[i].scale.set(1, 1, 1);
    }
    for (const [a, b] of pairs) {
      if (this.satelliteMeshes[a]) {
        (this.satelliteMeshes[a].material as THREE.MeshBasicMaterial).color.setHex(0xff2222);
        this.satelliteMeshes[a].scale.set(2.2, 2.2, 2.2);
      }
      if (this.satelliteMeshes[b]) {
        (this.satelliteMeshes[b].material as THREE.MeshBasicMaterial).color.setHex(0xff2222);
        this.satelliteMeshes[b].scale.set(2.2, 2.2, 2.2);
      }
    }
  }

  addGroundStation(gs: GroundStation): void {
    const group = new THREE.Group();
    const pos = latLonToThree(gs.latDeg, gs.lonDeg, 6371.02);
    group.position.copy(pos);
    group.lookAt(0, 0, 0);
    group.rotateX(-Math.PI / 2);

    const baseGeo = new THREE.CylinderGeometry(kmToRender(60), kmToRender(120), kmToRender(50), 16);
    const baseMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = kmToRender(25);
    group.add(base);

    const poleGeo = new THREE.CylinderGeometry(kmToRender(15), kmToRender(15), kmToRender(250), 8);
    const poleMat = new THREE.MeshBasicMaterial({ color: 0xff6633 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = kmToRender(175);
    group.add(pole);

    group.userData.gsId = gs.id;
    this.groundStationsGroup.add(group);
    this.groundStationMeshes.set(gs.id, group);
  }

  removeGroundStation(gsId: number): void {
    const g = this.groundStationMeshes.get(gsId);
    if (g) {
      this.groundStationsGroup.remove(g);
      this.groundStationMeshes.delete(gsId);
    }
  }

  highlightGroundStation(gsId: number | null): void {
    this.groundStationMeshes.forEach((group, id) => {
      const isSelected = id === gsId;
      group.traverse(obj => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
          if (obj.geometry instanceof THREE.CylinderGeometry && obj.position.y > kmToRender(100)) {
            obj.material.color.setHex(isSelected ? 0x00ff88 : 0xff6633);
          } else {
            obj.material.color.setHex(isSelected ? 0x00ffcc : 0xffaa33);
          }
        }
      });
      group.scale.setScalar(isSelected ? 1.5 : 1.0);
    });
  }

  highlightRoute(satellites: SatelliteOrbit[], route: RouteResult | null, timeSec: number): void {
    if (this.routePathMesh) {
      this.routeGroup.remove(this.routePathMesh);
      this.routePathMesh.geometry.dispose();
      (this.routePathMesh.material as THREE.Material).dispose();
      this.routePathMesh = null;
    }
    for (const m of this.routeSatHighlight) this.satellitesGroup.remove(m);
    this.routeSatHighlight = [];

    if (!route || !route.found || route.hops.length < 2) return;

    const points: THREE.Vector3[] = [];
    for (const satIdx of route.hops) {
      const pos = satellitePositionECI(satellites[satIdx], timeSec);
      points.push(eciVec3ToThree(pos));
      const hlGeo = new THREE.RingGeometry(kmToRender(30), kmToRender(60), 24);
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
      const hl = new THREE.Mesh(hlGeo, hlMat);
      hl.position.copy(eciVec3ToThree(pos));
      hl.lookAt(0, 0, 0);
      this.routeSatHighlight.push(hl);
      this.satellitesGroup.add(hl);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.95, linewidth: 3 });
    this.routePathMesh = new THREE.Line(geo, mat);
    this.routeGroup.add(this.routePathMesh);
  }

  updateRoutePosition(satellites: SatelliteOrbit[], route: RouteResult | null, timeSec: number): void {
    if (!route || !route.found || route.hops.length < 2) return;
    if (this.routePathMesh) {
      const positions = this.routePathMesh.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < route.hops.length; i++) {
        const pos = satellitePositionECI(satellites[route.hops[i]], timeSec);
        const p = eciVec3ToThree(pos);
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;
      }
      this.routePathMesh.geometry.attributes.position.needsUpdate = true;
    }
    for (let i = 0; i < this.routeSatHighlight.length && i < route.hops.length; i++) {
      const pos = satellitePositionECI(satellites[route.hops[i]], timeSec);
      this.routeSatHighlight[i].position.copy(eciVec3ToThree(pos));
      this.routeSatHighlight[i].lookAt(0, 0, 0);
    }
  }

  setLayerVisibility(layers: RenderLayers): void {
    this.orbitsGroup.visible = layers.orbits;
    this.subpointsGroup.visible = layers.subpoints;
    this.footprintsGroup.visible = layers.footprints;
    this.linksGroup.visible = layers.links;
  }

  onResize = (): void => {
    const rect = this.container.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight * 0.7;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
