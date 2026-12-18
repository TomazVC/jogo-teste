// Kit de materiais e geometria low poly com faces chapadas (flat shading).
import * as THREE from 'three';

const flatCache = new Map();

/** Material sólido de cor chapada, compartilhado por cor. */
export function flat(color, opts = {}) {
  const key = `${color}|${opts.emissive ?? ''}|${opts.ei ?? ''}|${opts.side ?? ''}`;
  if (!opts.unique && flatCache.has(key)) return flatCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: opts.roughness ?? 0.88,
    metalness: 0,
    emissive: opts.emissive ?? '#000000',
    emissiveIntensity: opts.ei ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  if (!opts.unique) flatCache.set(key, m);
  return m;
}

/** Material que brilha (cor HDR > 1 aciona o bloom). */
export function glow(color, intensity = 2, opts = {}) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({
    color: c,
    transparent: !!opts.additive || opts.opacity !== undefined,
    opacity: opts.opacity ?? 1,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !opts.additive,
    side: opts.side ?? THREE.FrontSide,
    fog: opts.fog ?? true,
  });
}

/** Deforma vértices de forma determinística (vértices coincidentes se movem juntos, sem rachaduras). */
export function jitter(geo, amount, seed = 1, opts = {}) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (opts.keepTop !== undefined && v.y >= opts.keepTop - 1e-4) continue;
    const h1 = hash(v.x * 3.1 + seed, v.y * 1.7, v.z * 2.3);
    const h2 = hash(v.x * 1.3, v.y * 2.9 + seed, v.z * 3.7);
    const h3 = hash(v.x * 2.7, v.y * 1.1, v.z * 1.9 + seed);
    pos.setXYZ(i, v.x + h1 * amount, v.y + h2 * amount * (opts.yScale ?? 1), v.z + h3 * amount);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function hash(x, y, z) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function mesh(geo, mat, parent, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? false;
  if (parent) parent.add(m);
  return m;
}
