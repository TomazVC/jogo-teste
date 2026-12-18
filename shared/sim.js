// Simulação da luta: determinística, sem dependências de renderização.
// Roda no servidor (online, autoritativo) e no navegador (modo treino).
import { NATIONS } from './nations.js';

export const TICK = 1 / 60;
export const ARENA_R = 14;
export const PLAYER_R = 0.6;
export const ROUND_TIME = 99;
export const WINS_NEEDED = 2;
export const INTRO_T = 2.6;
export const ROUND_END_T = 2.8;
export const BTN = { basic: 1, heavy: 2, special: 4, dash: 8 };

export const PILLARS = [45, 135, 225, 315].map((deg) => {
  const a = (deg * Math.PI) / 180;
  return { x: Math.cos(a) * 7, z: Math.sin(a) * 7, r: 1.25 };
});

const DASH_T = 0.17;
const DASH_SPEED = 21;
const DASH_IFRAMES = 0.22;
const FRICTION = 7;
const CAST_MOVE_MUL = 0.35;
const SLOW_MUL = 0.6;
const SPAWNS = [
  { x: -8, z: 0 },
  { x: 8, z: 0 },
];

export function createMatch(nations) {
  const s = {
    tick: 0,
    phase: 'intro',
    phaseT: INTRO_T,
    round: 1,
    timer: ROUND_TIME,
    winner: -1,
    matchWinner: -1,
    nextId: 1,
    players: nations.map((n, i) => makePlayer(n, i)),
    projs: [],
    walls: [],
  };
  resetRound(s);
  return s;
}

function makePlayer(nation, i) {
  const nat = NATIONS[nation];
  return {
    i,
    nation,
    x: 0, z: 0, px: 0, pz: 0,
    vx: 0, vz: 0, kx: 0, kz: 0,
    face: 0,
    hp: nat.maxHp,
    maxHp: nat.maxHp,
    cd: { basic: 0, heavy: 0, special: 0, dash: 0 },
    cast: null,
    dashT: 0, dx: 0, dz: 0,
    iframes: 0, stun: 0, slow: 0, flash: 0,
    alive: true,
    wins: 0,
  };
}

function resetRound(s) {
  s.projs.length = 0;
  s.walls.length = 0;
  s.timer = ROUND_TIME;
  s.winner = -1;
  s.players.forEach((p, i) => {
    const sp = SPAWNS[i];
    p.x = p.px = sp.x;
    p.z = p.pz = sp.z;
    p.vx = p.vz = p.kx = p.kz = 0;
    p.face = i === 0 ? Math.PI / 2 : -Math.PI / 2;
    p.hp = p.maxHp;
    p.cd.basic = p.cd.heavy = p.cd.special = p.cd.dash = 0;
    p.cast = null;
    p.dashT = p.iframes = p.stun = p.slow = p.flash = 0;
    p.alive = true;
  });
}

export function emptyInput() {
  return { mx: 0, mz: 0, ax: 0, az: 0, b: 0 };
}

/** Sanitiza um input vindo da rede ou do teclado. */
export function sanitizeInput(raw) {
  const out = emptyInput();
  if (!raw || typeof raw !== 'object') return out;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  let mx = num(raw.mx);
  let mz = num(raw.mz);
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  out.mx = mx;
  out.mz = mz;
  out.ax = Math.max(-40, Math.min(40, num(raw.ax)));
  out.az = Math.max(-40, Math.min(40, num(raw.az)));
  out.b = (num(raw.b) | 0) & 15;
  return out;
}

/** Avança a simulação um passo fixo. Retorna a lista de eventos do passo. */
export function step(s, inputs, dt = TICK) {
  const ev = [];
  s.tick++;

  if (s.phase === 'intro') {
    s.phaseT -= dt;
    if (s.phaseT <= 0) {
      s.phase = 'fight';
      ev.push({ t: 'fight' });
    }
  } else if (s.phase === 'fight') {
    s.timer -= dt;
  } else if (s.phase === 'roundEnd') {
    s.phaseT -= dt;
    if (s.phaseT <= 0) {
      const champ = s.players.findIndex((p) => p.wins >= WINS_NEEDED);
      if (champ >= 0) {
        s.phase = 'end';
        s.matchWinner = champ;
        ev.push({ t: 'matchEnd', winner: champ });
      } else {
        s.round++;
        resetRound(s);
        s.phase = 'intro';
        s.phaseT = INTRO_T;
        ev.push({ t: 'round', n: s.round });
      }
    }
  }

  const fighting = s.phase === 'fight';
  for (const p of s.players) updatePlayer(s, p, fighting ? inputs[p.i] : null, dt, ev);
  updateProjectiles(s, dt, ev);
  updateWalls(s, dt, ev);
  resolveCollisions(s);

  if (s.phase === 'fight' && s.timer <= 0) {
    s.timer = 0;
    const [a, b] = s.players;
    const ra = a.hp / a.maxHp;
    const rb = b.hp / b.maxHp;
    const w = ra === rb ? -1 : ra > rb ? 0 : 1;
    endRound(s, w, 'time', ev);
  }
  return ev;
}

function endRound(s, winner, reason, ev) {
  s.phase = 'roundEnd';
  s.phaseT = ROUND_END_T;
  s.winner = winner;
  if (winner >= 0) s.players[winner].wins++;
  for (const p of s.players) p.cast = null;
  ev.push({ t: 'roundEnd', winner, reason });
}

function updatePlayer(s, p, inp, dt, ev) {
  const nat = NATIONS[p.nation];
  p.px = p.x;
  p.pz = p.z;
  for (const k in p.cd) p.cd[k] = Math.max(0, p.cd[k] - dt);
  p.iframes = Math.max(0, p.iframes - dt);
  p.stun = Math.max(0, p.stun - dt);
  p.slow = Math.max(0, p.slow - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.dashT = Math.max(0, p.dashT - dt);

  const canAct = p.alive && p.stun <= 0 && inp;
  let mx = 0;
  let mz = 0;

  if (canAct) {
    mx = inp.mx;
    mz = inp.mz;
    if (!p.cast) {
      const fx = inp.ax - p.x;
      const fz = inp.az - p.z;
      if (fx * fx + fz * fz > 0.01) p.face = Math.atan2(fx, fz);
    }
  }

  if (p.cast) {
    if (!p.alive || p.stun > 0) {
      p.cast = null;
    } else {
      p.cast.t -= dt;
      if (p.cast.t <= 0) {
        const c = p.cast;
        p.cast = null;
        execute(s, p, c.k, c.ax, c.az, ev);
      }
    }
  } else if (canAct && p.dashT <= 0) {
    if (inp.b & BTN.dash && p.cd.dash <= 0) {
      let dx = mx;
      let dz = mz;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) { dx = Math.sin(p.face); dz = Math.cos(p.face); } else { dx /= len; dz /= len; }
      p.dx = dx;
      p.dz = dz;
      p.dashT = DASH_T;
      p.iframes = DASH_IFRAMES;
      p.cd.dash = nat.dashCd;
      ev.push({ t: 'dash', p: p.i, x: p.x, z: p.z, dx, dz });
    } else {
      for (const k of ['special', 'heavy', 'basic']) {
        if (inp.b & BTN[k] && p.cd[k] <= 0) {
          startCast(s, p, k, inp.ax, inp.az, ev);
          break;
        }
      }
    }
  }

  const speedMul = (p.cast ? CAST_MOVE_MUL : 1) * (p.slow > 0 ? SLOW_MUL : 1);
  let vx;
  let vz;
  if (p.dashT > 0) {
    vx = p.dx * DASH_SPEED;
    vz = p.dz * DASH_SPEED;
  } else {
    vx = mx * nat.speed * speedMul;
    vz = mz * nat.speed * speedMul;
  }
  const decay = Math.exp(-FRICTION * dt);
  p.kx *= decay;
  p.kz *= decay;
  p.vx = vx + p.kx;
  p.vz = vz + p.kz;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
}

function startCast(s, p, k, ax, az, ev) {
  const ab = NATIONS[p.nation].abilities[k];
  p.cd[k] = ab.cd;
  const fx = ax - p.x;
  const fz = az - p.z;
  if (fx * fx + fz * fz > 0.01) p.face = Math.atan2(fx, fz);
  else { ax = p.x + Math.sin(p.face); az = p.z + Math.cos(p.face); }
  if (ab.windup > 0) {
    p.cast = { k, t: ab.windup, total: ab.windup, ax, az };
    ev.push({ t: 'cast', p: p.i, k, v: ab.vfx, x: p.x, z: p.z, ax, az, w: ab.windup });
  } else {
    execute(s, p, k, ax, az, ev);
  }
}

function execute(s, p, k, ax, az, ev) {
  const ab = NATIONS[p.nation].abilities[k];
  let dx = ax - p.x;
  let dz = az - p.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.01) { dx = Math.sin(p.face); dz = Math.cos(p.face); } else { dx /= len; dz /= len; }
  p.face = Math.atan2(dx, dz);
  ev.push({ t: 'fire', p: p.i, k, v: ab.vfx, x: p.x, z: p.z, dx, dz });

  if (ab.heal) {
    p.hp = Math.min(p.maxHp, p.hp + ab.heal);
    ev.push({ t: 'heal', p: p.i, amt: ab.heal });
  }

  const foe = s.players[1 - p.i];
  if (ab.type === 'projectile') {
    const n = ab.count || 1;
    const base = Math.atan2(dx, dz);
    for (let j = 0; j < n; j++) {
      const a = base + (j - (n - 1) / 2) * (ab.spread || 0);
      const ddx = Math.sin(a);
      const ddz = Math.cos(a);
      const off = PLAYER_R + ab.radius * 0.5;
      s.projs.push({
        id: s.nextId++, o: p.i, v: ab.vfx,
        x: p.x + ddx * off, z: p.z + ddz * off,
        dx: ddx, dz: ddz, sp: ab.speed, r: ab.radius,
        dmg: ab.dmg, kb: ab.kb, life: ab.range / ab.speed,
        pierce: !!ab.pierce, ghost: !!ab.ghost, multiHit: ab.multiHit || 0,
        slow: ab.slow || 0, sturdy: !!ab.sturdy, hits: {}, age: 0,
      });
    }
  } else if (ab.type === 'cone') {
    if (foe.alive) {
      const fx = foe.x - p.x;
      const fz = foe.z - p.z;
      const d = Math.hypot(fx, fz);
      if (d <= ab.range + PLAYER_R) {
        const ang = Math.abs(angleDiff(Math.atan2(fx, fz), Math.atan2(dx, dz)));
        if (ang <= ab.angle / 2 || d < PLAYER_R * 2) {
          const nx = d > 0.01 ? fx / d : dx;
          const nz = d > 0.01 ? fz / d : dz;
          applyHit(s, foe, p, ab.dmg, nx, nz, ab.kb, ab.vfx, {}, ev);
        }
      }
    }
  } else if (ab.type === 'nova') {
    if (foe.alive) {
      const fx = foe.x - p.x;
      const fz = foe.z - p.z;
      const d = Math.hypot(fx, fz);
      if (d <= ab.radius + PLAYER_R) {
        const nx = d > 0.01 ? fx / d : dx;
        const nz = d > 0.01 ? fz / d : dz;
        applyHit(s, foe, p, ab.dmg, nx, nz, ab.kb, ab.vfx, { stun: ab.stun }, ev);
      }
    }
  } else if (ab.type === 'wall') {
    let cx = p.x + dx * ab.dist;
    let cz = p.z + dz * ab.dist;
    const r = Math.hypot(cx, cz);
    const maxR = ARENA_R - 1;
    if (r > maxR) { cx *= maxR / r; cz *= maxR / r; }
    const perpX = dz;
    const perpZ = -dx;
    const segs = [];
    for (let j = 0; j < ab.segs; j++) {
      const o = (j - (ab.segs - 1) / 2) * ab.spacing;
      segs.push({ x: cx + perpX * o, z: cz + perpZ * o });
    }
    const w = { id: s.nextId++, o: p.i, x: cx, z: cz, ang: Math.atan2(dx, dz), life: ab.life, maxLife: ab.life, r: ab.segR, segs };
    s.walls.push(w);
    // Quem estiver em cima da muralha é empurrado para fora.
    for (const pl of s.players) pushOutOfWall(pl, w);
  }
}

function applyHit(s, target, src, dmg, nx, nz, kb, vfx, extra, ev) {
  if (!target.alive || s.phase !== 'fight') return false;
  if (target.iframes > 0) {
    ev.push({ t: 'dodge', p: target.i, x: target.x, z: target.z });
    return false;
  }
  target.hp = Math.max(0, target.hp - dmg);
  target.kx += nx * kb;
  target.kz += nz * kb;
  target.flash = 0.18;
  if (extra.stun) target.stun = Math.max(target.stun, extra.stun);
  if (extra.slow) target.slow = Math.max(target.slow, extra.slow);
  if (kb >= 9 && target.cast) target.cast = null; // golpes pesados interrompem
  ev.push({ t: 'hit', p: target.i, by: src.i, dmg, x: target.x, z: target.z, nx, nz, kb, v: vfx, stun: extra.stun || 0 });
  if (target.hp <= 0) {
    target.alive = false;
    target.cast = null;
    ev.push({ t: 'ko', p: target.i, by: src.i, x: target.x, z: target.z });
    endRound(s, src.i, 'ko', ev);
  }
  return true;
}

function updateProjectiles(s, dt, ev) {
  const projs = s.projs;
  for (const pr of projs) {
    pr.x += pr.dx * pr.sp * dt;
    pr.z += pr.dz * pr.sp * dt;
    pr.life -= dt;
    pr.age += dt;
    if (pr.life <= 0 || Math.hypot(pr.x, pr.z) > ARENA_R + 3) {
      pr.dead = true;
      ev.push({ t: 'fizzle', id: pr.id, v: pr.v, x: pr.x, z: pr.z });
      continue;
    }
    if (!pr.ghost) {
      let blocked = false;
      for (const pi of PILLARS) {
        if (dist2(pr.x, pr.z, pi.x, pi.z) < (pi.r + pr.r) ** 2) { blocked = true; break; }
      }
      if (!blocked) {
        outer: for (const w of s.walls) {
          for (const sg of w.segs) {
            if (dist2(pr.x, pr.z, sg.x, sg.z) < (w.r + pr.r) ** 2) { blocked = true; break outer; }
          }
        }
      }
      if (blocked) {
        pr.dead = true;
        ev.push({ t: 'impact', id: pr.id, v: pr.v, x: pr.x, z: pr.z });
        continue;
      }
    }
    for (const p of s.players) {
      if (p.i === pr.o || !p.alive) continue;
      if (dist2(pr.x, pr.z, p.x, p.z) >= (PLAYER_R + pr.r) ** 2) continue;
      const src = s.players[pr.o];
      if (pr.multiHit) {
        const next = pr.hits[p.i] ?? 0;
        if (pr.age >= next) {
          pr.hits[p.i] = pr.age + pr.multiHit;
          // O ciclone puxa o alvo para o centro.
          const pull = 2.5;
          p.kx += (pr.x - p.x) * pull + pr.dx * pr.kb;
          p.kz += (pr.z - p.z) * pull + pr.dz * pr.kb;
          applyHit(s, p, src, pr.dmg, pr.dx, pr.dz, 0, pr.v, {}, ev);
        }
      } else if (pr.hits[p.i] === undefined) {
        const landed = applyHit(s, p, src, pr.dmg, pr.dx, pr.dz, pr.kb, pr.v, { slow: pr.slow }, ev);
        pr.hits[p.i] = landed ? 1 : 0;
        if (landed && !pr.pierce) {
          pr.dead = true;
          break;
        }
      }
    }
  }
  // Projéteis inimigos que se chocam se anulam (os perfurantes vencem).
  for (let a = 0; a < projs.length; a++) {
    const A = projs[a];
    if (A.dead) continue;
    for (let b = a + 1; b < projs.length; b++) {
      const B = projs[b];
      if (B.dead || B.o === A.o) continue;
      if (A.ghost || B.ghost) continue;
      if (dist2(A.x, A.z, B.x, B.z) < (A.r + B.r) ** 2) {
        if (!A.pierce && !(A.sturdy && !B.sturdy && !B.pierce)) A.dead = true;
        if (!B.pierce && !(B.sturdy && !A.sturdy && !A.pierce)) B.dead = true;
        if (A.dead || B.dead) ev.push({ t: 'clash', x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, a: A.v, b: B.v });
        if (A.dead) break;
      }
    }
  }
  s.projs = projs.filter((p) => !p.dead);
}

function updateWalls(s, dt, ev) {
  for (const w of s.walls) {
    w.life -= dt;
    if (w.life <= 0) ev.push({ t: 'wallBreak', id: w.id, x: w.x, z: w.z });
  }
  s.walls = s.walls.filter((w) => w.life > 0);
}

function pushOutOfWall(p, w) {
  for (const sg of w.segs) pushOutCircle(p, sg.x, sg.z, w.r);
}

function pushOutCircle(p, cx, cz, r) {
  const min = PLAYER_R + r;
  let dx = p.x - cx;
  let dz = p.z - cz;
  let d = Math.hypot(dx, dz);
  if (d >= min) return;
  if (d < 0.0001) { dx = 1; dz = 0; d = 1; }
  p.x = cx + (dx / d) * min;
  p.z = cz + (dz / d) * min;
}

function resolveCollisions(s) {
  const [a, b] = s.players;
  for (let iter = 0; iter < 2; iter++) {
    for (const p of s.players) {
      for (const pi of PILLARS) pushOutCircle(p, pi.x, pi.z, pi.r);
      for (const w of s.walls) pushOutOfWall(p, w);
      const r = Math.hypot(p.x, p.z);
      const max = ARENA_R - PLAYER_R;
      if (r > max) { p.x *= max / r; p.z *= max / r; }
    }
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = PLAYER_R * 2;
    if (d < min && a.alive && b.alive) {
      const nx = d > 0.0001 ? dx / d : 1;
      const nz = d > 0.0001 ? dz / d : 0;
      const push = (min - d) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
    }
  }
}

/** Cópia enxuta do estado para enviar pela rede. */
export function snapshot(s) {
  return {
    tick: s.tick,
    phase: s.phase,
    phaseT: s.phaseT,
    round: s.round,
    timer: s.timer,
    winner: s.winner,
    matchWinner: s.matchWinner,
    players: s.players.map((p) => ({
      i: p.i, nation: p.nation, x: p.x, z: p.z, vx: p.vx, vz: p.vz, face: p.face,
      hp: p.hp, maxHp: p.maxHp, cd: { ...p.cd },
      cast: p.cast ? { k: p.cast.k, t: p.cast.t, total: p.cast.total, ax: p.cast.ax, az: p.cast.az } : null,
      dashT: p.dashT, iframes: p.iframes, stun: p.stun, slow: p.slow, flash: p.flash,
      alive: p.alive, wins: p.wins,
    })),
    projs: s.projs.map((p) => ({ id: p.id, o: p.o, v: p.v, x: p.x, z: p.z, dx: p.dx, dz: p.dz, sp: p.sp, r: p.r })),
    walls: s.walls.map((w) => ({ id: w.id, o: w.o, x: w.x, z: w.z, ang: w.ang, life: w.life, maxLife: w.maxLife, r: w.r, segs: w.segs })),
  };
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}
