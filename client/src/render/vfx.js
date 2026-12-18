// Efeitos visuais: partículas em pool (sem alocação por quadro), projéteis, telegrafia, impactos.
import * as THREE from 'three';
import { ability } from '../../../shared/nations.js';
import { flat, glow, jitter, seeded } from './kit.js';

// Paletas de 3 valores: borda escura, corpo, núcleo quente (HDR > 1 aciona o bloom)
const PAL = {
  fire: { dark: [0.35, 0.06, 0.02], mid: [1.5, 0.45, 0.08], hot: [2.2, 1.2, 0.4] },
  water: { dark: [0.04, 0.14, 0.32], mid: [0.25, 0.75, 1.6], hot: [1.0, 1.6, 2.0] },
  ice: { dark: [0.1, 0.25, 0.4], mid: [0.6, 1.2, 1.7], hot: [1.4, 1.8, 2.1] },
  earth: { dark: [0.22, 0.18, 0.15], mid: [0.55, 0.46, 0.36], hot: [1.6, 1.0, 0.35] },
  air: { dark: [0.3, 0.45, 0.45], mid: [0.85, 1.25, 1.2], hot: [1.5, 1.9, 1.8] },
};
const ELEMENT_OF = {
  fireball: 'fire', flamecone: 'fire', firenova: 'fire',
  waterbolt: 'water', tidalwave: 'water', iceshard: 'ice',
  rock: 'earth', stonewall: 'earth', quake: 'earth',
  airblade: 'air', gust: 'air', tornado: 'air',
};
const NATION_ELEMENT = { brasa: 'fire', mare: 'water', rocha: 'earth', vento: 'air' };
export const elementOf = (v) => ELEMENT_OF[v] || 'air';

const HAND_Y = 1.15;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

class ParticlePool {
  constructor(scene, geo, mat, n, additive, bounce = false) {
    this.n = n;
    this.additive = additive;
    this.bounce = bounce;
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.renderOrder = additive ? 5 : 0;
    scene.add(this.mesh);
    const F = () => new Float32Array(n);
    Object.assign(this, { px: F(), py: F(), pz: F(), vx: F(), vy: F(), vz: F(), life: F(), max: F(), s0: F(), s1: F(), cr: F(), cg: F(), cb: F(), grav: F(), drag: F(), rot: F(), spin: F() });
    this.next = 0;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, _m);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, col, grav = 0, drag = 0, spin = 0) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.cr[i] = col[0]; this.cg[i] = col[1]; this.cb[i] = col[2];
    this.grav[i] = grav; this.drag[i] = drag;
    this.rot[i] = x * 7 + z * 3; this.spin[i] = spin;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        _m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= d; this.vy[i] *= d; this.vz[i] *= d;
      this.vy[i] += this.grav[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.bounce && this.py[i] < 0.05) { this.py[i] = 0.05; this.vy[i] *= -0.3; this.vx[i] *= 0.7; this.vz[i] *= 0.7; }
      this.rot[i] += this.spin[i] * dt;
      const k = 1 - this.life[i] / this.max[i];
      const s = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      _p.set(this.px[i], this.py[i], this.pz[i]);
      _e.set(this.rot[i], this.rot[i] * 0.7, 0);
      _q.setFromEuler(_e);
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
      const f = this.additive ? 1 - k * k : 1;
      _c.setRGB(this.cr[i] * f, this.cg[i] * f, this.cb[i] * f);
      this.mesh.setColorAt(i, _c);
    }
    if (any || this.wasAny) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.wasAny = any;
  }

  clear() {
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < this.n; i++) { this.life[i] = 0; this.mesh.setMatrixAt(i, _m); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const easeOutBack = (t) => { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

export class Vfx {
  constructor(scene) {
    this.scene = scene;
    this.rng = seeded(4242);
    // Estilhaços chapados (combinam com o low poly); cores > 1 brilham com o bloom sem estourar em branco.
    this.glowP = new ParticlePool(scene, new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), 1400, false);
    this.solidP = new ParticlePool(scene, new THREE.DodecahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), 500, false, true);
    this.fx = [];
    this.projVis = new Map();
    this.wallVis = new Map();
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 7, 1.6);
      l.userData.t = 0;
      scene.add(l);
      this.lights.push(l);
    }
    this.G = {
      ico: new THREE.IcosahedronGeometry(1, 0),
      octa: new THREE.OctahedronGeometry(1, 0),
      dodeca: jitter(new THREE.DodecahedronGeometry(1, 0), 0.12, 3),
      ring: new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2),
      disc: new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
      cone: new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0),
      crescent: new THREE.TorusGeometry(0.5, 0.07, 3, 12, Math.PI).rotateX(Math.PI / 2).translate(0, 0, -0.2),
      slab: jitter(new THREE.DodecahedronGeometry(1, 0), 0.1, 17),
    };
    this.M = {
      stone: flat('#857766'),
      stoneDark: flat('#6a5e52'),
      water: new THREE.MeshStandardMaterial({ color: '#3b86c8', emissive: new THREE.Color(0.15, 0.5, 1.0), emissiveIntensity: 1.1, flatShading: true, roughness: 0.35, transparent: true, opacity: 0.92 }),
    };
  }

  // --- utilidades -------------------------------------------------------
  r(a = -1, b = 1) { return a + (b - a) * this.rng(); }

  burst(el, x, y, z, n, speed, opts = {}) {
    const P = PAL[el];
    for (let i = 0; i < n; i++) {
      let dx = this.r(); let dy = this.r(opts.upMin ?? -0.3, 1); let dz = this.r();
      if (opts.dir) { dx = opts.dir[0] + this.r() * (opts.spread ?? 0.6); dz = opts.dir[1] + this.r() * (opts.spread ?? 0.6); dy = this.r(0, 0.6); }
      const len = Math.hypot(dx, dy, dz) || 1;
      const sp = speed * this.r(0.4, 1);
      const col = this.rng() < 0.35 ? P.hot : P.mid;
      if (el === 'earth' && !opts.glowOnly) {
        this.solidP.spawn(x, y, z, (dx / len) * sp, (dy / len) * sp + 2, (dz / len) * sp, this.r(0.5, 0.9), this.r(0.07, 0.16), 0.02, this.rng() < 0.5 ? P.mid : P.dark, -14, 0.5, this.r(-8, 8));
      } else {
        this.glowP.spawn(x, y, z, (dx / len) * sp, (dy / len) * sp, (dz / len) * sp, this.r(0.25, 0.5) * (opts.lifeMul ?? 1), this.r(0.08, 0.2) * (opts.size ?? 1), 0, col, opts.grav ?? 0, 3, this.r(-6, 6));
      }
    }
  }

  light(x, y, z, color, intensity, dur = 0.25) {
    const free = this.lights.filter((x) => !x.userData.owner);
    if (!free.length) return;
    const l = free.reduce((a, b) => (a.userData.t < b.userData.t ? a : b));
    l.position.set(x, y, z);
    l.color.set(color);
    l.userData.base = intensity;
    l.userData.t = dur;
    l.userData.dur = dur;
    l.intensity = intensity;
  }

  addFx(fx) { this.fx.push(fx); return fx; }

  tempMesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = false;
    this.scene.add(m);
    return m;
  }

  shockwave(el, x, z, radius, dur = 0.4, y = 0.06) {
    const P = PAL[el];
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...P.mid).multiplyScalar(0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = this.tempMesh(this.G.ring, mat, x, y, z);
    let t = 0;
    this.addFx({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        const e = 1 - Math.pow(1 - k, 3);
        m.scale.setScalar(0.3 + e * radius);
        mat.opacity = 1 - k;
        return k < 1;
      },
      dispose: () => { m.removeFromParent(); mat.dispose(); },
    });
  }

  decal(x, z, radius, color, opacity, life, opts = {}) {
    const geo = opts.sector ? new THREE.CircleGeometry(1, 24, opts.sector[0], opts.sector[1]).rotateX(-Math.PI / 2) : this.G.disc;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = this.tempMesh(geo, mat, x, 0.02, z);
    m.scale.setScalar(radius);
    if (opts.rotY !== undefined) m.rotation.y = opts.rotY;
    let t = 0;
    this.addFx({
      update: (dt) => { t += dt; mat.opacity = opacity * Math.max(0, 1 - t / life); return t < life; },
      dispose: () => { m.removeFromParent(); mat.dispose(); if (opts.sector) geo.dispose(); },
    });
  }

  // --- eventos da simulação --------------------------------------------
  handle(ev, ctx) {
    switch (ev.t) {
      case 'cast': return this.onCast(ev, ctx);
      case 'fire': return this.onFire(ev, ctx);
      case 'hit': {
        const el = elementOf(ev.v);
        const y = 1.1;
        const big = ev.kb >= 9 || ev.dmg >= 13;
        this.burst(el, ev.x, y, ev.z, big ? 28 : 14, big ? 11 : 7, { dir: [ev.nx, ev.nz], spread: 0.9 });
        this.burst(el, ev.x, y, ev.z, 6, 4, { glowOnly: true, size: 0.8 });
        this.hitStar(ev.x, y, ev.z, PAL[el].hot, big ? 1.2 : 0.8);
        this.light(ev.x, 1.5, ev.z, `rgb(${PAL[el].mid.map((v) => Math.min(255, v * 90) | 0).join(',')})`, big ? 30 : 16, 0.22);
        if (ev.stun) this.shockwave('earth', ev.x, ev.z, 1.6, 0.3, 1.2);
        return;
      }
      case 'impact': {
        const el = elementOf(ev.v);
        this.burst(el, ev.x, HAND_Y, ev.z, 12, 5);
        this.burst(el, ev.x, HAND_Y, ev.z, 5, 3, { glowOnly: true });
        return;
      }
      case 'fizzle': this.burst(elementOf(ev.v), ev.x, HAND_Y, ev.z, 5, 2, { glowOnly: true, size: 0.7 }); return;
      case 'clash': {
        this.burst(elementOf(ev.a), ev.x, HAND_Y, ev.z, 10, 6, { glowOnly: true });
        this.burst(elementOf(ev.b), ev.x, HAND_Y, ev.z, 10, 6, { glowOnly: true });
        this.hitStar(ev.x, HAND_Y, ev.z, [1.6, 1.6, 1.6], 0.7);
        return;
      }
      case 'wallBreak': {
        const w = this.wallVis.get(ev.id);
        const segs = w ? w.segs : [{ x: ev.x, z: ev.z }];
        for (const s of segs) this.burst('earth', s.x, 0.8, s.z, 7, 4);
        return;
      }
      case 'dash': {
        const el = NATION_ELEMENT[ctx.nationOf(ev.p)];
        for (let i = 0; i < 16; i++) {
          const k = i / 16;
          const x = ev.x + ev.dx * k * 3.2;
          const z = ev.z + ev.dz * k * 3.2;
          this.glowP.spawn(x + this.r(-0.2, 0.2), this.r(0.4, 1.6), z + this.r(-0.2, 0.2), -ev.dx * 2, this.r(0, 1), -ev.dz * 2, 0.3 + k * 0.2, 0.14, 0, PAL[el].mid, 0, 2);
        }
        return;
      }
      case 'heal': {
        const p = ctx.posOf(ev.p);
        for (let i = 0; i < 24; i++) {
          const a = this.r(0, Math.PI * 2);
          this.glowP.spawn(p.x + Math.cos(a) * 0.7, this.r(0.1, 1.2), p.z + Math.sin(a) * 0.7, 0, this.r(1.5, 3), 0, this.r(0.6, 1), 0.09, 0, [0.6, 2.6, 1.6], 0, 0.5);
        }
        return;
      }
      case 'ko': {
        const el = NATION_ELEMENT[ctx.nationOf(ev.by)];
        this.burst(el, ev.x, 1.1, ev.z, 30, 13);
        this.shockwave(el, ev.x, ev.z, 7, 0.6);
        this.hitStar(ev.x, 1.1, ev.z, [1.8, 1.8, 1.8], 1.6);
        this.light(ev.x, 2, ev.z, '#ffffff', 25, 0.5);
        return;
      }
      default:
    }
  }

  hitStar(x, y, z, col, size) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...col), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = this.tempMesh(this.G.octa, mat, x, y, z);
    let t = 0;
    this.addFx({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / 0.16);
        m.scale.set(size * (0.4 + k), size * (1.6 - k) * 0.6, size * (0.4 + k));
        m.rotation.y += dt * 8;
        mat.opacity = 1 - k;
        return k < 1;
      },
      dispose: () => { m.removeFromParent(); mat.dispose(); },
    });
  }

  onCast(ev, ctx) {
    const ab = ability(ctx.playerOf(ev.p),ev.k);
    const el = elementOf(ev.v);
    const P = PAL[el];
    const color = new THREE.Color(...P.mid).multiplyScalar(0.45);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const fillMat = mat.clone();
    let m;
    let follow = true;
    const aimAng = Math.atan2(ev.ax - ev.x, ev.az - ev.z);
    if (ab.type === 'nova') {
      m = new THREE.Group();
      const ringM = new THREE.Mesh(this.G.ring, mat);
      const fill = new THREE.Mesh(this.G.disc, fillMat);
      fill.scale.setScalar(0.999);
      ringM.add(fill);
      m.add(ringM);
      m.scale.setScalar(ab.radius);
      this.scene.add(m);
    } else if (ab.type === 'cone') {
      const geo = new THREE.CircleGeometry(ab.range, 24, Math.PI / 2 - ab.angle / 2, ab.angle).rotateX(-Math.PI / 2);
      m = this.tempMesh(geo, fillMat, ev.x, 0.04, ev.z);
      m.userData.geo = geo;
      m.rotation.y = aimAng + Math.PI;
    } else if (ab.type === 'wall') {
      follow = false;
      const geo = new THREE.BoxGeometry(ab.segs * ab.spacing, 0.05, 0.9);
      m = this.tempMesh(geo, fillMat, ev.x + Math.sin(aimAng) * ab.dist, 0.05, ev.z + Math.cos(aimAng) * ab.dist);
      m.userData.geo = geo;
      m.rotation.y = aimAng;
    } else {
      const len = Math.min(ab.range, 8);
      const w = (ab.radius || 0.4) * 2 * (ab.count ? 2.2 : 1);
      const geo = new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2);
      m = this.tempMesh(geo, fillMat, ev.x, 0.04, ev.z);
      m.userData.geo = geo;
      m.rotation.y = aimAng;
    }
    m.position.y = 0.04;
    let t = 0;
    const dur = ev.w;
    this.addFx({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        mat.opacity = 0.35 + k * 0.45;
        fillMat.opacity = 0.08 + k * 0.22;
        if (follow) {
          const p = ctx.posOf(ev.p);
          m.position.x = p.x; m.position.z = p.z;
        }
        // Sucção de energia para as mãos (antecipação)
        const p = ctx.posOf(ev.p);
        for (let i = 0; i < 2; i++) {
          const a = this.r(0, Math.PI * 2);
          const rr = this.r(0.9, 1.6);
          const life = 0.22;
          const ox = Math.cos(a) * rr;
          const oz = Math.sin(a) * rr;
          const oy = this.r(-0.5, 0.9);
          this.glowP.spawn(p.x + ox, HAND_Y + oy, p.z + oz, -ox / life, -oy / life, -oz / life, life, 0.05, 0.12, P.hot, 0, 0);
        }
        return k < 1;
      },
      dispose: () => {
        m.removeFromParent();
        mat.dispose();
        fillMat.dispose();
        if (m.userData.geo) m.userData.geo.dispose();
      },
    });
  }

  onFire(ev, ctx) {
    const el = elementOf(ev.v);
    const P = PAL[el];
    const hx = ev.x + ev.dx * 0.7;
    const hz = ev.z + ev.dz * 0.7;
    const ang = Math.atan2(ev.dx, ev.dz);
    const ab = ability(ctx.playerOf(ev.p),ev.k);
    switch (ev.v) {
      case 'fireball': case 'waterbolt': case 'iceshard': case 'rock': case 'airblade':
        this.burst(el, hx, HAND_Y, hz, 6, 3, { glowOnly: true, size: 0.8, dir: [ev.dx, ev.dz], spread: 0.5 });
        return;
      case 'flamecone': {
        for (let i = 0; i < 60; i++) {
          const a = ang + this.r(-ab.angle / 2, ab.angle / 2);
          const sp = this.r(8, 17);
          const col = this.rng() < 0.4 ? P.hot : this.rng() < 0.8 ? P.mid : P.dark;
          this.glowP.spawn(hx, HAND_Y + this.r(-0.15, 0.15), hz, Math.sin(a) * sp, this.r(-0.5, 1.8), Math.cos(a) * sp, this.r(0.25, 0.42), this.r(0.18, 0.34), 0.02, col, 2, 3.5, this.r(-5, 5));
        }
        this.decal(ev.x, ev.z, ab.range, '#1d0f0b', 0.45, 2.5, { sector: [Math.PI / 2 - ab.angle / 2, ab.angle], rotY: ang + Math.PI });
        this.light(hx + ev.dx * 2, 1.4, hz + ev.dz * 2, '#ff7a30', 40, 0.35);
        return;
      }
      case 'firenova': {
        this.shockwave('fire', ev.x, ev.z, ab.radius, 0.45);
        this.flameSpikes(ev.x, ev.z, ab.radius);
        for (let i = 0; i < 40; i++) {
          const a = this.r(0, Math.PI * 2);
          const sp = this.r(6, 14);
          this.glowP.spawn(ev.x, this.r(0.3, 1.4), ev.z, Math.cos(a) * sp, this.r(0, 3), Math.sin(a) * sp, this.r(0.3, 0.5), this.r(0.14, 0.26), 0.05, this.rng() < 0.25 ? P.hot : P.mid, 1, 3.2);
        }
        this.decal(ev.x, ev.z, ab.radius, '#1d0f0b', 0.4, 3);
        this.light(ev.x, 1.5, ev.z, '#ff8040', 30, 0.5);
        return;
      }
      case 'quake': {
        this.shockwave('earth', ev.x, ev.z, ab.radius, 0.5);
        this.rockSpikes(ev.x, ev.z, ab.radius);
        for (let i = 0; i < 40; i++) {
          const a = this.r(0, Math.PI * 2);
          const rr = this.r(0.5, ab.radius);
          this.solidP.spawn(ev.x + Math.cos(a) * rr, 0.2, ev.z + Math.sin(a) * rr, this.r(-1, 1), this.r(3, 7), this.r(-1, 1), this.r(0.6, 1.1), this.r(0.08, 0.2), 0.03, this.rng() < 0.5 ? P.mid : P.dark, -16, 0.4, this.r(-8, 8));
        }
        this.light(ev.x, 1.2, ev.z, '#ffb060', 25, 0.4);
        return;
      }
      case 'stonewall': {
        const cx = ev.x + ev.dx * ab.dist;
        const cz = ev.z + ev.dz * ab.dist;
        for (let i = 0; i < 26; i++) {
          const o = this.r(-ab.segs * ab.spacing / 2, ab.segs * ab.spacing / 2);
          this.solidP.spawn(cx + ev.dz * o, 0.2, cz - ev.dx * o, this.r(-2, 2), this.r(3, 6), this.r(-2, 2), this.r(0.5, 0.9), this.r(0.08, 0.18), 0.03, P.mid, -16, 0.5, this.r(-8, 8));
        }
        return;
      }
      case 'gust': {
        this.gustArcs(hx, hz, ang, ab);
        for (let i = 0; i < 50; i++) {
          const a = ang + this.r(-ab.angle / 2, ab.angle / 2);
          const sp = this.r(12, 22);
          this.glowP.spawn(hx, HAND_Y + this.r(-0.6, 0.6), hz, Math.sin(a) * sp, 0, Math.cos(a) * sp, this.r(0.2, 0.35), 0.07, 0.02, P.mid, 0, 2.5);
        }
        return;
      }
      case 'tidalwave':
        this.burst('water', hx, 0.6, hz, 30, 6, { dir: [ev.dx, ev.dz], spread: 1.2, grav: -10, lifeMul: 1.4 });
        return;
      case 'tornado':
        for (let i = 0; i < 30; i++) {
          const a = this.r(0, Math.PI * 2);
          this.glowP.spawn(hx + Math.cos(a) * 1.2, 0.2, hz + Math.sin(a) * 1.2, -Math.sin(a) * 6, this.r(1, 4), Math.cos(a) * 6, this.r(0.3, 0.5), 0.1, 0, P.mid, 0, 2);
        }
        return;
      default:
    }
  }

  flameSpikes(x, z, radius) {
    const n = 20;
    const meshes = [];
    const mat = glow('#ff7a2c', 1.3, { additive: true, opacity: 1 });
    const matCore = glow('#ffc070', 1.6, { additive: true, opacity: 1 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = radius * (0.55 + (i % 3) * 0.15);
      const m = this.tempMesh(this.G.cone, i % 2 ? mat : matCore, x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr);
      m.rotation.z = Math.cos(a) * -0.25;
      m.rotation.x = Math.sin(a) * 0.25;
      m.userData.h = 1.2 + (i % 4) * 0.35;
      meshes.push(m);
    }
    let t = 0;
    const dur = 0.55;
    this.addFx({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / dur);
        const up = k < 0.3 ? easeOutBack(k / 0.3) : 1 - (k - 0.3) / 0.7;
        for (const m of meshes) m.scale.set(0.28 * Math.max(0.01, up), m.userData.h * Math.max(0.01, up), 0.28 * Math.max(0.01, up));
        mat.opacity = matCore.opacity = 1 - Math.max(0, (k - 0.5) * 2);
        return k < 1;
      },
      dispose: () => { for (const m of meshes) m.removeFromParent(); mat.dispose(); matCore.dispose(); },
    });
  }

  rockSpikes(x, z, radius) {
    const meshes = [];
    const rings = [radius * 0.35, radius * 0.65, radius * 0.92];
    rings.forEach((rr, ri) => {
      const n = 7 + ri * 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ri * 0.4;
        const m = this.tempMesh(this.G.cone, i % 2 ? this.M.stone : this.M.stoneDark, x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr);
        m.castShadow = true;
        m.rotation.set(Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35);
        m.userData.delay = ri * 0.07;
        m.userData.h = 0.9 + this.rng() * 0.8;
        m.userData.w = 0.32 + this.rng() * 0.15;
        m.scale.setScalar(0.001);
        meshes.push(m);
      }
    });
    let t = 0;
    const dur = 1.1;
    this.addFx({
      update: (dt) => {
        t += dt;
        for (const m of meshes) {
          const lt = t - m.userData.delay;
          let s = 0;
          if (lt > 0) s = lt < 0.18 ? easeOutBack(lt / 0.18) : lt < 0.7 ? 1 : Math.max(0, 1 - (lt - 0.7) / 0.3);
          m.scale.set(m.userData.w * Math.max(0.001, s), m.userData.h * Math.max(0.001, s), m.userData.w * Math.max(0.001, s));
        }
        return t < dur;
      },
      dispose: () => { for (const m of meshes) m.removeFromParent(); },
    });
  }

  gustArcs(x, z, ang, ab) {
    const arcs = [];
    for (let i = 0; i < 3; i++) {
      const mat = glow('#d8fff6', 1.8, { additive: true, opacity: 0.9, side: THREE.DoubleSide });
      const geo = new THREE.TorusGeometry(1, 0.04, 3, 16, ab.angle).rotateZ(Math.PI / 2 - ab.angle / 2).rotateX(Math.PI / 2);
      const m = this.tempMesh(geo, mat, x, HAND_Y - 0.3 + i * 0.3, z);
      m.rotation.y = ang;
      m.userData = { geo, mat, delay: i * 0.06 };
      arcs.push(m);
    }
    let t = 0;
    this.addFx({
      update: (dt) => {
        t += dt;
        for (const m of arcs) {
          const k = Math.max(0, Math.min(1, (t - m.userData.delay) / 0.35));
          m.scale.setScalar(0.5 + k * ab.range);
          m.userData.mat.opacity = k > 0 ? 0.9 * (1 - k) : 0;
        }
        return t < 0.5;
      },
      dispose: () => { for (const m of arcs) { m.removeFromParent(); m.userData.geo.dispose(); m.userData.mat.dispose(); } },
    });
  }

  // --- projéteis e muralhas (sincronizados a partir do estado) ----------
  syncProjectiles(projs, dt, ext = 0) {
    const seen = new Set();
    for (const pr of projs) {
      seen.add(pr.id);
      let v = this.projVis.get(pr.id);
      if (!v) {
        v = this.makeProjectile(pr);
        if(pr.v==='rock'||pr.v==='iceshard')v.group.scale.setScalar(pr.r/(pr.v==='rock'?.55:.32));
        this.projVis.set(pr.id, v);
      }
      const x = pr.x + pr.dx * pr.sp * ext;
      const z = pr.z + pr.dz * pr.sp * ext;
      v.group.position.x = x;
      v.group.position.z = z;
      v.group.rotation.y = Math.atan2(pr.dx, pr.dz);
      v.update(dt, x, z, pr);
    }
    for (const [id, v] of this.projVis) {
      if (!seen.has(id)) { v.dispose(); this.projVis.delete(id); }
    }
  }

  makeProjectile(pr) {
    const el = elementOf(pr.v);
    const P = PAL[el];
    const group = new THREE.Group();
    group.position.y = HAND_Y;
    this.scene.add(group);
    const mats = [];
    const own = (m) => { mats.push(m); return m; };
    const add = (geo, mat, sx, sy, sz) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz ?? sx);
      group.add(m);
      return m;
    };
    let spin = null;
    let trail = () => {};
    let lightOn = false;
    switch (pr.v) {
      case 'fireball': {
        add(this.G.ico, own(glow('#ffd08a', 3.6)), 0.2);
        const shell = add(this.G.ico, own(glow('#ff6a20', 1.4, { additive: true, opacity: 0.8 })), 0.38);
        spin = (dt, t) => { shell.rotation.x += dt * 7; shell.rotation.y += dt * 5; shell.scale.setScalar(0.38 + Math.sin(t * 30) * 0.05); };
        trail = (x, z) => {
          this.glowP.spawn(x + this.r(-0.1, 0.1), HAND_Y + this.r(-0.1, 0.1), z + this.r(-0.1, 0.1), this.r(-0.5, 0.5), this.r(0.5, 1.5), this.r(-0.5, 0.5), 0.3, 0.3, 0, this.rng() < 0.3 ? P.hot : P.mid, 1, 1, 4);
        };
        lightOn = true;
        break;
      }
      case 'waterbolt': {
        add(this.G.ico, this.M.water, 0.24, 0.24, 0.5);
        add(this.G.ico, own(glow('#bdf0ff', 2.4)), 0.1, 0.1, 0.25);
        trail = (x, z) => { this.glowP.spawn(x, HAND_Y, z, this.r(-0.8, 0.8), this.r(0, 2), this.r(-0.8, 0.8), 0.35, 0.08, 0, P.mid, -10, 0.5); };
        break;
      }
      case 'iceshard': {
        const s = add(this.G.octa, own(glow('#c8f4ff', 2.2)), 0.11, 0.11, 0.48);
        spin = (dt) => { s.rotation.z += dt * 10; };
        trail = (x, z) => { if (this.rng() < 0.6) this.glowP.spawn(x, HAND_Y, z, 0, 0, 0, 0.25, 0.06, 0, P.hot, 0, 0); };
        break;
      }
      case 'rock': {
        const r = add(this.G.dodeca, this.M.stone, 0.48);
        r.castShadow = true;
        spin = (dt) => { r.rotation.x += dt * 9; r.rotation.y += dt * 3; };
        trail = (x, z) => { if (this.rng() < 0.5) this.solidP.spawn(x, HAND_Y - 0.2, z, this.r(-0.5, 0.5), this.r(0, 1), this.r(-0.5, 0.5), 0.5, 0.07, 0.02, P.mid, -10, 1, 6); };
        break;
      }
      case 'airblade': {
        const a = add(this.G.crescent, own(glow('#e8fff8', 2.2, { additive: true, opacity: 0.95, side: THREE.DoubleSide })), 1);
        const b = add(this.G.crescent, own(glow('#9fe8d8', 1.4, { additive: true, opacity: 0.7, side: THREE.DoubleSide })), 0.7);
        b.position.z = -0.15;
        spin = (dt, t) => { a.rotation.z = Math.sin(t * 20) * 0.2; b.rotation.z = -a.rotation.z; };
        trail = (x, z) => { this.glowP.spawn(x, HAND_Y, z, 0, 0, 0, 0.18, 0.07, 0, P.mid, 0, 0); };
        break;
      }
      case 'tidalwave': {
        group.position.y = 0;
        const blobs = [];
        for (let i = 0; i < 7; i++) {
          const xx = -1.6 + (i / 6) * 3.2;
          const b = add(this.G.ico, this.M.water, 0.55, 0.95, 0.5);
          b.position.set(xx, 0.6, -0.25 * xx * xx);
          b.castShadow = true;
          blobs.push(b);
          const crest = add(this.G.ico, own(glow('#e8fbff', 1.6)), 0.22, 0.12, 0.22);
          crest.position.set(xx, 1.45, -0.25 * xx * xx + 0.15);
          blobs.push(crest);
        }
        spin = (dt, t) => {
          blobs.forEach((b, i) => { b.position.y = (i % 2 ? 1.45 : 0.6) + Math.sin(t * 9 + i) * 0.08; });
          group.scale.y = Math.min(1, t * 5);
        };
        trail = (x, z) => {
          for (let i = 0; i < 2; i++) {
            const o = this.r(-1.6, 1.6);
            const ang = group.rotation.y;
            this.glowP.spawn(x + Math.cos(ang) * o, this.r(0.8, 1.6), z - Math.sin(ang) * o, this.r(-1, 1), this.r(1, 3), this.r(-1, 1), 0.45, 0.1, 0, P.hot, -9, 0.5);
          }
        };
        break;
      }
      case 'tornado': {
        group.position.y = 0;
        const rings = [];
        for (let i = 0; i < 6; i++) {
          const r = 0.35 + i * 0.2;
          const geo = new THREE.CylinderGeometry(r, r * 0.65, 0.5, 9, 1, true);
          const mat = own(glow('#bfeee4', 0.45 + (5 - i) * 0.05, { additive: true, opacity: 0.38, side: THREE.DoubleSide }));
          const m = new THREE.Mesh(geo, mat);
          m.position.y = 0.3 + i * 0.45;
          m.userData.geo = geo;
          group.add(m);
          rings.push(m);
        }
        spin = (dt, t) => {
          rings.forEach((m, i) => {
            m.rotation.y += dt * (9 - i);
            m.position.x = Math.sin(t * 5 + i * 0.7) * 0.12 * i;
            m.position.z = Math.cos(t * 4 + i * 0.7) * 0.12 * i;
          });
          group.scale.setScalar(Math.min(1, t * 4));
        };
        trail = (x, z) => {
          const a = this.r(0, Math.PI * 2);
          const rr = this.r(0.4, 1.3);
          this.solidP.spawn(x + Math.cos(a) * rr, this.r(0.2, 2.4), z + Math.sin(a) * rr, -Math.sin(a) * 7, this.r(1, 3), Math.cos(a) * 7, 0.4, 0.07, 0.02, [0.6, 0.6, 0.55], -2, 1, 8);
          this.glowP.spawn(x + Math.cos(a) * rr, this.r(0.2, 2.6), z + Math.sin(a) * rr, -Math.sin(a) * 6, 2, Math.cos(a) * 6, 0.3, 0.08, 0, P.mid, 0, 1);
        };
        break;
      }
      default:
        add(this.G.ico, own(glow('#ffffff', 2)), 0.25);
    }
    let t = 0;
    let light = null;
    if (lightOn) {
      light = this.lights.find((l) => l.userData.t <= 0 && !l.userData.owner);
      if (light) { light.userData.owner = pr.id; light.color.set('#ff8a3c'); light.intensity = 9; }
    }
    return {
      group,
      update: (dt, x, z) => {
        t += dt;
        if (spin) spin(dt, t);
        trail(x, z);
        if (light) light.position.set(x, HAND_Y + 0.3, z);
      },
      dispose: () => {
        group.removeFromParent();
        group.traverse((o) => { if (o.userData && o.userData.geo) o.userData.geo.dispose(); });
        for (const m of mats) m.dispose();
        if (light) { light.userData.owner = null; light.intensity = 0; }
      },
    };
  }

  syncWalls(walls) {
    const seen = new Set();
    for (const w of walls) {
      seen.add(w.id);
      let v = this.wallVis.get(w.id);
      if (!v) {
        const group = new THREE.Group();
        this.scene.add(group);
        const slabs = w.segs.map((s, i) => {
          const m = new THREE.Mesh(this.G.slab, i % 2 ? this.M.stone : this.M.stoneDark);
          m.position.set(s.x, 0, s.z);
          m.rotation.y = w.ang + i * 0.7;
          m.castShadow = true;
          m.receiveShadow = true;
          m.userData.h = 1.15 + ((i * 37) % 5) * 0.08;
          group.add(m);
          return m;
        });
        v = { group, slabs, segs: w.segs };
        this.wallVis.set(w.id, v);
      }
      const age = w.maxLife - w.life;
      const rise = Math.min(1, age / 0.22);
      const up = rise < 1 ? easeOutBack(rise) : 1;
      const sink = w.life < 0.35 ? w.life / 0.35 : 1;
      for (const m of v.slabs) {
        const h = m.userData.h;
        m.scale.set(w.r * 1.05, h, w.r * 1.05);
        m.position.y = -h + (h * 0.95) * up * sink;
      }
    }
    for (const [id, v] of this.wallVis) {
      if (!seen.has(id)) { v.group.removeFromParent(); this.wallVis.delete(id); }
    }
  }

  // --- quadro ------------------------------------------------------------
  update(dt) {
    this.glowP.update(dt);
    this.solidP.update(dt);
    for (let i = this.fx.length - 1; i >= 0; i--) {
      if (!this.fx[i].update(dt)) { this.fx[i].dispose(); this.fx.splice(i, 1); }
    }
    for (const l of this.lights) {
      if (l.userData.owner) continue;
      if (l.userData.t > 0) {
        l.userData.t -= dt;
        l.intensity = Math.max(0, l.userData.base * (l.userData.t / l.userData.dur));
      } else l.intensity = 0;
    }
  }

  /** Partículas contínuas de estado (atordoado, lento). */
  ambient(x, z, state) {
    if (state.stun > 0 && this.rng() < 0.5) {
      const a = this.r(0, Math.PI * 2);
      this.glowP.spawn(x + Math.cos(a) * 0.35, 2.2, z + Math.sin(a) * 0.35, -Math.sin(a) * 2, 0, Math.cos(a) * 2, 0.3, 0.07, 0.07, [3, 2.6, 0.8], 0, 0);
    }
    if (state.slow > 0 && this.rng() < 0.3) {
      this.glowP.spawn(x + this.r(-0.4, 0.4), 0.1, z + this.r(-0.4, 0.4), 0, this.r(0.3, 1), 0, 0.5, 0.06, 0, PAL.ice.hot, 0, 0);
    }
  }

  clear() {
    for (const f of this.fx) f.dispose();
    this.fx.length = 0;
    for (const v of this.projVis.values()) v.dispose();
    this.projVis.clear();
    for (const v of this.wallVis.values()) v.group.removeFromParent();
    this.wallVis.clear();
    this.glowP.clear();
    this.solidP.clear();
    for (const l of this.lights) { l.intensity = 0; l.userData.t = 0; l.userData.owner = null; }
  }
}

export { PAL, NATION_ELEMENT };
