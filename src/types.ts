export const EARTH_RADIUS_KM = 6371.0;
export const GM = 398600.4418;
export const EARTH_ROTATION_RATE = 7.2921159e-5;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LatLon {
  lat: number;
  lon: number;
}

export interface ConstellationParams {
  numPlanes: number;
  satsPerPlane: number;
  altitudeKm: number;
  inclinationDeg: number;
  minElevationDeg: number;
}

export interface SatelliteOrbit {
  id: number;
  planeIndex: number;
  satIndexInPlane: number;
  semiMajorAxis: number;
  inclination: number;
  raan: number;
  trueAnomaly0: number;
  meanMotion: number;
}

export interface GroundStation {
  id: number;
  name: string;
  latDeg: number;
  lonDeg: number;
  heightKm: number;
}

export interface PassInfo {
  satelliteId: number;
  aosTime: number;
  losTime: number;
  maxElevationDeg: number;
}

export interface Link {
  from: number;
  to: number;
  distanceKm: number;
}

export interface RouteResult {
  hops: number[];
  totalDistanceKm: number;
  found: boolean;
}

export interface CoveragePoint {
  latDeg: number;
  lonDeg: number;
  coverageCount: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const vecAdd = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const vecSub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const vecScale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const vecDot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const vecCross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
});
export const vecLen = (a: Vec3): number => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const vecNorm = (a: Vec3): Vec3 => {
  const l = vecLen(a);
  return l > 1e-12 ? { x: a.x / l, y: a.y / l, z: a.z / l } : { x: 0, y: 0, z: 0 };
};
export const vecDist = (a: Vec3, b: Vec3): number => vecLen(vecSub(a, b));
