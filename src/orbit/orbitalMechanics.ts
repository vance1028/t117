import {
  EARTH_RADIUS_KM, GM, EARTH_ROTATION_RATE, DEG2RAD, RAD2DEG,
  Vec3, LatLon, ConstellationParams, SatelliteOrbit, vec
} from '../types';

export function computeOrbitalPeriod(semiMajorAxisKm: number): number {
  return 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxisKm, 3) / GM);
}

export function computeMeanMotion(semiMajorAxisKm: number): number {
  return Math.sqrt(GM / Math.pow(semiMajorAxisKm, 3));
}

export function buildWalkerConstellation(params: ConstellationParams): SatelliteOrbit[] {
  const { numPlanes, satsPerPlane, altitudeKm, inclinationDeg } = params;
  const satellites: SatelliteOrbit[] = [];
  const semiMajorAxis = EARTH_RADIUS_KM + altitudeKm;
  const inclination = inclinationDeg * DEG2RAD;
  const raanStep = (2 * Math.PI) / numPlanes;
  const phaseStep = (2 * Math.PI) / satsPerPlane;
  const interPlanePhaseShift = (2 * Math.PI) / (numPlanes * satsPerPlane);
  const meanMotion = computeMeanMotion(semiMajorAxis);

  let id = 0;
  for (let p = 0; p < numPlanes; p++) {
    const raan = p * raanStep;
    for (let s = 0; s < satsPerPlane; s++) {
      const trueAnomaly0 = s * phaseStep + p * interPlanePhaseShift;
      satellites.push({
        id: id++,
        planeIndex: p,
        satIndexInPlane: s,
        semiMajorAxis,
        inclination,
        raan,
        trueAnomaly0,
        meanMotion
      });
    }
  }
  return satellites;
}

export function satellitePositionECI(sat: SatelliteOrbit, timeSec: number): Vec3 {
  const theta = sat.trueAnomaly0 + sat.meanMotion * timeSec;
  const r = sat.semiMajorAxis;
  const i = sat.inclination;
  const omega = sat.raan;

  const xOrbit = r * Math.cos(theta);
  const yOrbit = r * Math.sin(theta);

  const cosO = Math.cos(omega);
  const sinO = Math.sin(omega);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const x = (cosO * cosT - sinO * sinT * cosI) * r;
  const y = (sinO * cosT + cosO * sinT * cosI) * r;
  const z = (sinT * sinI) * r;

  return vec(x, y, z);
}

export function eciToEcef(posECI: Vec3, timeSec: number): Vec3 {
  const theta = EARTH_ROTATION_RATE * timeSec;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  return vec(
    cosT * posECI.x + sinT * posECI.y,
    -sinT * posECI.x + cosT * posECI.y,
    posECI.z
  );
}

export function ecefToGeodetic(posECEF: Vec3): LatLon {
  const x = posECEF.x;
  const y = posECEF.y;
  const z = posECEF.z;
  const p = Math.sqrt(x * x + y * y);
  const lon = Math.atan2(y, x);
  let lat = Math.atan2(z, p);
  let alt = 0;
  const a = EARTH_RADIUS_KM;
  const e2 = 0.00669437999014;
  for (let iter = 0; iter < 10; iter++) {
    const sinLat = Math.sin(lat);
    const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
    alt = p / Math.cos(lat) - N;
    lat = Math.atan2(z, p * (1 - e2 * N / (N + alt)));
  }
  return { lat: lat * RAD2DEG, lon: lon * RAD2DEG };
}

export function geodeticToEcef(latDeg: number, lonDeg: number, heightKm: number = 0): Vec3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const a = EARTH_RADIUS_KM;
  const e2 = 0.00669437999014;
  const sinLat = Math.sin(lat);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const r = (N + heightKm) * Math.cos(lat);
  return vec(
    r * Math.cos(lon),
    r * Math.sin(lon),
    (N * (1 - e2) + heightKm) * sinLat
  );
}

export function subSatellitePoint(sat: SatelliteOrbit, timeSec: number): LatLon {
  const eci = satellitePositionECI(sat, timeSec);
  const ecef = eciToEcef(eci, timeSec);
  return ecefToGeodetic(ecef);
}

export function generateOrbitPoints(sat: SatelliteOrbit, numPoints: number = 128, timeSec: number = 0): Vec3[] {
  const points: Vec3[] = [];
  const period = 2 * Math.PI / sat.meanMotion;
  for (let i = 0; i <= numPoints; i++) {
    const t = timeSec + (i / numPoints) * period;
    points.push(satellitePositionECI(sat, t));
  }
  return points;
}

export function rotationAngleFromECEF(posECEF: Vec3): { lat: number; lon: number } {
  const latRad = Math.asin(Math.max(-1, Math.min(1, posECEF.z / EARTH_RADIUS_KM)));
  const lonRad = Math.atan2(posECEF.y, posECEF.x);
  return { lat: latRad, lon: lonRad };
}
