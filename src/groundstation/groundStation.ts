import {
  EARTH_RADIUS_KM, DEG2RAD, RAD2DEG,
  Vec3, SatelliteOrbit, GroundStation, PassInfo,
  vec, vecSub, vecLen, vecDot, vecNorm
} from '../types';
import { satellitePositionECI, eciToEcef, geodeticToEcef } from '../orbit/orbitalMechanics';

export function computeElevationAngle(
  satECEF: Vec3,
  gsECEF: Vec3
): number {
  const toSat = vecSub(satECEF, gsECEF);
  const gsUp = vecNorm(gsECEF);
  const dist = vecLen(toSat);
  if (dist < 1e-9) return 90;
  const cosEl = vecDot(toSat, gsUp) / dist;
  return Math.max(-90, Math.min(90, Math.asin(Math.max(-1, Math.min(1, cosEl))) * RAD2DEG));
}

export function isSatelliteVisible(
  sat: SatelliteOrbit,
  gs: GroundStation,
  timeSec: number,
  minElevationDeg: number
): boolean {
  const satECI = satellitePositionECI(sat, timeSec);
  const satECEF = eciToEcef(satECI, timeSec);
  const gsECEF = geodeticToEcef(gs.latDeg, gs.lonDeg, gs.heightKm);
  const elev = computeElevationAngle(satECEF, gsECEF);
  if (elev < minElevationDeg) return false;
  const toSat = vecSub(satECEF, gsECEF);
  const gsUp = vecNorm(gsECEF);
  if (vecDot(toSat, gsUp) <= 0) return false;
  return true;
}

export function countVisibleSatellites(
  satellites: SatelliteOrbit[],
  gs: GroundStation,
  timeSec: number,
  minElevationDeg: number
): number {
  let count = 0;
  for (const sat of satellites) {
    if (isSatelliteVisible(sat, gs, timeSec, minElevationDeg)) count++;
  }
  return count;
}

export function findNextPass(
  sat: SatelliteOrbit,
  gs: GroundStation,
  startTimeSec: number,
  minElevationDeg: number,
  searchWindowSec: number = 7200,
  stepSec: number = 10
): PassInfo | null {
  let inPass = false;
  let aos = -1;
  let maxElev = -Infinity;
  let maxElevTime = 0;
  let prevElev = -180;

  for (let t = startTimeSec; t <= startTimeSec + searchWindowSec; t += stepSec) {
    const satECI = satellitePositionECI(sat, t);
    const satECEF = eciToEcef(satECI, t);
    const gsECEF = geodeticToEcef(gs.latDeg, gs.lonDeg, gs.heightKm);
    const elev = computeElevationAngle(satECEF, gsECEF);

    if (!inPass && elev >= minElevationDeg && prevElev < minElevationDeg) {
      aos = t - stepSec * (minElevationDeg - prevElev) / Math.max(1e-6, (elev - prevElev));
      inPass = true;
      maxElev = elev;
      maxElevTime = t;
    } else if (inPass) {
      if (elev > maxElev) {
        maxElev = elev;
        maxElevTime = t;
      }
      if (elev < minElevationDeg && prevElev >= minElevationDeg) {
        const los = t - stepSec * (elev - minElevationDeg) / Math.max(1e-6, (prevElev - elev));
        return {
          satelliteId: sat.id,
          aosTime: aos,
          losTime: los,
          maxElevationDeg: maxElev
        };
      }
    }
    prevElev = elev;
  }

  if (inPass) {
    return {
      satelliteId: sat.id,
      aosTime: aos,
      losTime: startTimeSec + searchWindowSec,
      maxElevationDeg: maxElev
    };
  }
  return null;
}

export function findAllUpcomingPasses(
  satellites: SatelliteOrbit[],
  gs: GroundStation,
  startTimeSec: number,
  minElevationDeg: number,
  searchWindowSec: number = 7200
): PassInfo[] {
  const passes: PassInfo[] = [];
  for (const sat of satellites) {
    const pass = findNextPass(sat, gs, startTimeSec, minElevationDeg, searchWindowSec);
    if (pass) passes.push(pass);
  }
  passes.sort((a, b) => a.aosTime - b.aosTime);
  return passes;
}

export function findNearestNextPass(
  satellites: SatelliteOrbit[],
  gs: GroundStation,
  startTimeSec: number,
  minElevationDeg: number,
  searchWindowSec: number = 14400
): PassInfo | null {
  const passes = findAllUpcomingPasses(satellites, gs, startTimeSec, minElevationDeg, searchWindowSec);
  return passes.length > 0 ? passes[0] : null;
}

export function formatDuration(seconds: number): string {
  if (seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
