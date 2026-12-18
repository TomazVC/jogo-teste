// IA do modo treino. Lê o estado da simulação e produz um input como um jogador faria.
import { NATIONS,ability } from './nations.js';
import { PILLARS, PLAYER_R, BTN, emptyInput } from './sim.js';

export const BOT_LEVELS = {
  facil: { label: 'Fácil', think: 0.38, aimErr: 0.3, lead: 0.2, dodge: 0.2, aggression: 0.45, special: 0.35 },
  normal: { label: 'Normal', think: 0.2, aimErr: 0.14, lead: 0.6, dodge: 0.5, aggression: 0.75, special: 0.7 },
  dificil: { label: 'Difícil', think: 0.09, aimErr: 0.05, lead: 0.95, dodge: 0.85, aggression: 1, special: 1 },
};

const PREFERRED_DIST = { brasa: 6.5, mare: 8, rocha: 7, vento: 8.5 };

export function createRng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createBot(level = 'normal', seed = 99) {
  return {
    cfg: BOT_LEVELS[level] || BOT_LEVELS.normal,
    rng: createRng(seed),
    thinkT: 0,
    strafe: 1,
    strafeT: 0,
    aimOff: 0,
    plan: emptyInput(),
    judged: new Set(),
    dodgeDir: null,
  };
}

export function botInput(bot, s, idx, dt) {
  const me = s.players[idx];
  const foe = s.players[1 - idx];
  const nat = NATIONS[me.nation];
  const cfg = bot.cfg;
  const rng = bot.rng;
  const inp = bot.plan;

  if (s.phase !== 'fight' || !me.alive) return emptyInput();

  // Esquiva reativa: avaliada todo passo, mas cada projétil só é "julgado" uma vez.
  const threat = findThreat(s, me);
  if (threat && !bot.judged.has(threat.id)) {
    bot.judged.add(threat.id);
    if (rng() < cfg.dodge) {
      const side = rng() < 0.5 ? 1 : -1;
      bot.dodgeDir = { x: -threat.dz * side, z: threat.dx * side, useDash: me.cd.dash <= 0 && threat.t < 0.3 };
    }
  }

  bot.thinkT -= dt;
  bot.strafeT -= dt;
  if (bot.strafeT <= 0) {
    bot.strafe = rng() < 0.5 ? 1 : -1;
    bot.strafeT = 1.2 + rng() * 2;
  }

  if (bot.thinkT <= 0) {
    bot.thinkT = cfg.think * (0.7 + rng() * 0.6);
    bot.aimOff = (rng() - 0.5) * 2 * cfg.aimErr;
    inp.b = 0;

    const fx = foe.x - me.x;
    const fz = foe.z - me.z;
    const dist = Math.hypot(fx, fz) || 0.001;
    const nx = fx / dist;
    const nz = fz / dist;

    // Movimento: manter distância preferida + andar de lado.
    const pref = PREFERRED_DIST[me.nation] ?? 7;
    let mx = 0;
    let mz = 0;
    const radial = (dist - pref) / 3;
    mx += nx * clamp(radial, -1, 1);
    mz += nz * clamp(radial, -1, 1);
    mx += -nz * bot.strafe * 0.8;
    mz += nx * bot.strafe * 0.8;
    // Fugir das bordas e dos pilares.
    const r = Math.hypot(me.x, me.z);
    if (r > s.radius - 3) { mx -= (me.x / r) * 1.5; mz -= (me.z / r) * 1.5; }
    for (const p of PILLARS) {
      const dx = me.x - p.x;
      const dz = me.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < p.r + 1.6) { mx += (dx / d) * 1.2; mz += (dz / d) * 1.2; }
    }
    const ml = Math.hypot(mx, mz);
    inp.mx = ml > 1 ? mx / ml : mx;
    inp.mz = ml > 1 ? mz / ml : mz;

    // Mira com antecipação do movimento do oponente.
    const basic = nat.abilities.basic;
    const travel = dist / basic.speed;
    const px = foe.x + foe.vx * travel * cfg.lead;
    const pz = foe.z + foe.vz * travel * cfg.lead;
    const ang = Math.atan2(px - me.x, pz - me.z) + bot.aimOff;
    const ad = Math.hypot(px - me.x, pz - me.z);
    inp.ax = me.x + Math.sin(ang) * ad;
    inp.az = me.z + Math.cos(ang) * ad;

    if (!foe.alive) return emptyInput();
    const aggressive = rng() < cfg.aggression;

    // Escolha de golpes.
    const sp = ability(me,'special');
    const hv = nat.abilities.heavy;
    if (me.cd.special <= 0 && rng() < cfg.special && wantsAbility(sp, dist)) {
      inp.b |= BTN.special;
    } else if (me.cd.heavy <= 0 && aggressive && wantsAbility(hv, dist, threat)) {
      inp.b |= BTN.heavy;
      if (hv.type === 'cone' && dist > hv.range * 0.8) {
        // aproxima para acertar o cone
        inp.mx = nx; inp.mz = nz;
      }
    } else if (me.cd.basic <= 0 && dist < basic.range * 0.9 && aggressive && clearShot(me, foe, s)) {
      inp.b |= BTN.basic;
    }
    // Avançar para o cone/nova quando pronto.
    if (me.cd.special <= 0 && sp.type === 'nova' && dist > sp.radius * 0.8 && dist < sp.radius * 2) {
      inp.mx = nx; inp.mz = nz;
    }
  }

  const out = { ...inp };
  if (bot.dodgeDir) {
    out.mx = bot.dodgeDir.x;
    out.mz = bot.dodgeDir.z;
    if (bot.dodgeDir.useDash) out.b |= BTN.dash;
    bot.dodgeDir = null;
  }
  // Os botões de golpe valem só no passo em que foram decididos.
  inp.b = 0;
  const danger=s.zones.find(z=>z.o!==idx && z.left<.34 && Math.hypot(z.x-me.x,z.z-me.z)<z.r+.6);
  if(danger && cfg.aggression>.5){
    const a=Math.atan2(me.x-danger.x,me.z-danger.z);
    out.mx=Math.sin(a);out.mz=Math.cos(a);
    if(me.cd.dash<=0 && danger.left<.18)out.b=BTN.dash;
  }else if(s.rune && Math.hypot(me.x,me.z)<6){
    const r=Math.hypot(me.x,me.z)||1;
    out.mx=-me.x/r;out.mz=-me.z/r;
  }
  if(me.power>=100 && !me.cast)out.b=BTN.ult;
  else if(me.cd.dash>0 && threat?.t<.16 && cfg.dodge>=.5)out.b=BTN.guard;
  return out;
}

function wantsAbility(ab, dist, threat) {
  switch (ab.type) {
    case 'cone': return dist < ab.range * 0.95;
    case 'nova': return dist < ab.radius * 0.85;
    case 'wall': return !!threat || (dist > 5 && dist < 11);
    case 'projectile': return dist < ab.range * 0.85;
    default: return false;
  }
}

function findThreat(s, me) {
  let best = null;
  for (const pr of s.projs) {
    if (pr.o === me.i) continue;
    const rx = me.x - pr.x;
    const rz = me.z - pr.z;
    const vx = pr.dx * pr.sp;
    const vz = pr.dz * pr.sp;
    const vv = vx * vx + vz * vz;
    const t = (rx * vx + rz * vz) / vv;
    if (t < 0 || t > 0.6) continue;
    const cx = pr.x + vx * t - me.x;
    const cz = pr.z + vz * t - me.z;
    if (Math.hypot(cx, cz) < PLAYER_R + pr.r + 0.25) {
      if (!best || t < best.t) best = { id: pr.id, t, dx: pr.dx, dz: pr.dz };
    }
  }
  return best;
}

function clearShot(me, foe, s) {
  const dx = foe.x - me.x;
  const dz = foe.z - me.z;
  const len2 = dx * dx + dz * dz;
  const blockers = [...PILLARS];
  for (const w of s.walls) for (const sg of w.segs) blockers.push({ x: sg.x, z: sg.z, r: w.r });
  for (const b of blockers) {
    const t = clamp(((b.x - me.x) * dx + (b.z - me.z) * dz) / len2, 0, 1);
    const cx = me.x + dx * t - b.x;
    const cz = me.z + dz * t - b.z;
    if (Math.hypot(cx, cz) < b.r + 0.3) return false;
  }
  return true;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
