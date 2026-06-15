import {
  EARTH_RADIUS_KM, Vec3, SatelliteOrbit, Link, RouteResult,
  vec, vecSub, vecLen, vecDot, vecNorm
} from '../types';
import { satellitePositionECI } from '../orbit/orbitalMechanics';

export function isLineOfSightUnobstructed(posA: Vec3, posB: Vec3): boolean {
  const ab = vecSub(posB, posA);
  const ao = vecScale(posA, -1);
  const lenAb = vecLen(ab);
  if (lenAb < 1e-9) return true;
  const abNorm = vecNorm(ab);
  const t = -vecDot(ao, abNorm) / lenAb;
  if (t < 0 || t > 1) return true;
  const closest = {
    x: posA.x + ab.x * t,
    y: posA.y + ab.y * t,
    z: posA.z + ab.z * t
  };
  const distToCenter = vecLen(closest);
  return distToCenter >= EARTH_RADIUS_KM * 0.999;
}

export function canEstablishInterSatelliteLink(
  satA: SatelliteOrbit,
  satB: SatelliteOrbit,
  timeSec: number,
  maxDistanceKm: number
): boolean {
  if (satA.id === satB.id) return false;
  const posA = satellitePositionECI(satA, timeSec);
  const posB = satellitePositionECI(satB, timeSec);
  const dist = vecLen(vecSub(posA, posB));
  if (dist > maxDistanceKm) return false;
  return isLineOfSightUnobstructed(posA, posB);
}

export function computeInterSatelliteLinks(
  satellites: SatelliteOrbit[],
  timeSec: number,
  maxDistanceKm: number
): Link[] {
  const links: Link[] = [];
  const n = satellites.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const posA = satellitePositionECI(satellites[i], timeSec);
      const posB = satellitePositionECI(satellites[j], timeSec);
      const dist = vecLen(vecSub(posA, posB));
      if (dist <= maxDistanceKm && isLineOfSightUnobstructed(posA, posB)) {
        links.push({ from: i, to: j, distanceKm: dist });
      }
    }
  }
  return links;
}

export function countConnectedComponents(satellites: SatelliteOrbit[], links: Link[]): number {
  const n = satellites.length;
  const parent: number[] = new Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (const link of links) {
    union(link.from, link.to);
  }
  const roots = new Set<number>();
  for (let i = 0; i < n; i++) roots.add(find(i));
  return roots.size;
}

export function findShortestPath(
  satellites: SatelliteOrbit[],
  links: Link[],
  fromId: number,
  toId: number,
  timeSec: number
): RouteResult {
  if (fromId === toId) {
    return { hops: [fromId], totalDistanceKm: 0, found: true };
  }
  const n = satellites.length;
  const adj: Map<number, { node: number; dist: number }[]> = new Map();
  for (let i = 0; i < n; i++) adj.set(i, []);
  for (const link of links) {
    adj.get(link.from)!.push({ node: link.to, dist: link.distanceKm });
    adj.get(link.to)!.push({ node: link.from, dist: link.distanceKm });
  }

  const dist: number[] = new Array(n).fill(Infinity);
  const prev: number[] = new Array(n).fill(-1);
  const visited: boolean[] = new Array(n).fill(false);
  dist[fromId] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let minDist = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < minDist) {
        minDist = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === toId) break;
    visited[u] = true;
    for (const edge of adj.get(u) || []) {
      const v = edge.node;
      if (!visited[v] && dist[u] + edge.dist < dist[v]) {
        dist[v] = dist[u] + edge.dist;
        prev[v] = u;
      }
    }
  }

  if (dist[toId] === Infinity) {
    return { hops: [], totalDistanceKm: 0, found: false };
  }

  const path: number[] = [];
  let cur = toId;
  while (cur !== -1) {
    path.unshift(cur);
    cur = prev[cur];
  }
  return { hops: path, totalDistanceKm: dist[toId], found: true };
}

export function findProximityPairs(
  satellites: SatelliteOrbit[],
  timeSec: number,
  thresholdKm: number
): [number, number][] {
  const pairs: [number, number][] = [];
  const n = satellites.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const posA = satellitePositionECI(satellites[i], timeSec);
      const posB = satellitePositionECI(satellites[j], timeSec);
      const dist = vecLen(vecSub(posA, posB));
      if (dist <= thresholdKm) {
        pairs.push([i, j]);
      }
    }
  }
  return pairs;
}

function vecScale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}
