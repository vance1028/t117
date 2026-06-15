import * as THREE from 'three';
import { EARTH_RADIUS_KM, DEG2RAD, RAD2DEG, LatLon } from '../types';

export const SCALE = 0.0001;
export const EARTH_RENDER_RADIUS = EARTH_RADIUS_KM * SCALE;

export function kmToRender(km: number): number {
  return km * SCALE;
}

export function renderToKm(r: number): number {
  return r / SCALE;
}

export function eciVec3ToThree(pos: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(pos.x * SCALE, pos.z * SCALE, -pos.y * SCALE);
}

export function latLonToThree(latDeg: number, lonDeg: number, radiusKm: number = EARTH_RADIUS_KM): THREE.Vector3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const r = radiusKm * SCALE;
  return new THREE.Vector3(
    r * Math.cos(lat) * Math.cos(lon),
    r * Math.sin(lat),
    -r * Math.cos(lat) * Math.sin(lon)
  );
}

export function generateEarthTexture(): THREE.Texture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d')!;

  const oceanGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  oceanGrad.addColorStop(0, '#0a1628');
  oceanGrad.addColorStop(0.5, '#0d2847');
  oceanGrad.addColorStop(1, '#0a1628');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const continents = [
    { cx: 0.22, cy: 0.35, rw: 0.12, rh: 0.15 },
    { cx: 0.27, cy: 0.58, rw: 0.08, rh: 0.14 },
    { cx: 0.48, cy: 0.42, rw: 0.10, rh: 0.08 },
    { cx: 0.52, cy: 0.58, rw: 0.13, rh: 0.16 },
    { cx: 0.54, cy: 0.30, rw: 0.15, rh: 0.12 },
    { cx: 0.72, cy: 0.38, rw: 0.16, rh: 0.22 },
    { cx: 0.88, cy: 0.72, rw: 0.07, rh: 0.07 },
    { cx: 0.15, cy: 0.72, rw: 0.04, rh: 0.04 },
    { cx: 0.30, cy: 0.78, rw: 0.08, rh: 0.06 },
    { cx: 0.52, cy: 0.14, rw: 0.35, rh: 0.06 },
    { cx: 0.08, cy: 0.30, rw: 0.06, rh: 0.10 },
    { cx: 0.78, cy: 0.30, rw: 0.06, rh: 0.08 },
    { cx: 0.95, cy: 0.30, rw: 0.08, rh: 0.05 },
  ];

  for (const c of continents) {
    const color = `hsl(${90 + Math.random() * 40}, ${30 + Math.random() * 20}%, ${25 + Math.random() * 15}%)`;
    ctx.fillStyle = color;
    const baseX = c.cx * canvas.width;
    const baseY = c.cy * canvas.height;
    for (let i = 0; i < 80; i++) {
      const dx = (Math.random() - 0.5) * c.rw * canvas.width * 1.2;
      const dy = (Math.random() - 0.5) * c.rh * canvas.height * 1.2;
      const dist = Math.sqrt((dx / (c.rw * canvas.width)) ** 2 + (dy / (c.rh * canvas.height)) ** 2);
      if (dist > 1) continue;
      const falloff = Math.pow(1 - dist, 0.5);
      const r = (20 + Math.random() * 60) * falloff;
      ctx.beginPath();
      ctx.arc(baseX + dx, baseY + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const iceGrad = ctx.createLinearGradient(0, 0, 0, canvas.height * 0.08);
  iceGrad.addColorStop(0, 'rgba(220,240,255,0.85)');
  iceGrad.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = iceGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height * 0.08);

  const iceGrad2 = ctx.createLinearGradient(0, canvas.height * 0.92, 0, canvas.height);
  iceGrad2.addColorStop(0, 'rgba(220,240,255,0)');
  iceGrad2.addColorStop(1, 'rgba(220,240,255,0.85)');
  ctx.fillStyle = iceGrad2;
  ctx.fillRect(0, canvas.height * 0.92, canvas.width, canvas.height * 0.08);

  ctx.strokeStyle = 'rgba(100,150,200,0.08)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = (0.5 - lat / 180) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const x = ((lon + 180) / 360) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function coverageColor(coverageCount: number): THREE.Color {
  if (coverageCount <= 0) return new THREE.Color(0x222233);
  if (coverageCount === 1) return new THREE.Color(0x2d6a4f);
  if (coverageCount === 2) return new THREE.Color(0x40916c);
  if (coverageCount === 3) return new THREE.Color(0x52b788);
  if (coverageCount === 4) return new THREE.Color(0x74c69d);
  if (coverageCount >= 5 && coverageCount < 8) return new THREE.Color(0x95d5b2);
  if (coverageCount >= 8 && coverageCount < 12) return new THREE.Color(0xb7e4c7);
  return new THREE.Color(0xd8f3dc);
}
