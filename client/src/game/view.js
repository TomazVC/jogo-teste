import { createField } from '../render/field.js';
import { ULT, ability } from '../../../shared/nations.js';
import { PILLARS } from '../../../shared/sim.js';
// Liga o estado da simulação ao mundo 3D: personagens, câmera, efeitos, som e HUD.
import * as THREE from 'three';
import { NATIONS } from '../../../shared/nations.js';
import { buildCharacter } from '../render/characters.js';
import { sfx } from '../audio.js';
import { elementOf } from '../render/vfx.js';

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const dampAngle = (a, b, rate, dt) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-rate * dt));
};

const TRAUMA_DECAY = 1.5;
const MAX_OFFSET = 0.6;
const MAX_ROLL = 0.05;

export class FightView {
  constructor(stage, vfx, hud) {
    this.stage = stage;
    this.field = createField(stage.scene);
    this.vfx = vfx;
    this.hud = hud;
    this.chars = [];
    this.visual = [];
    this.trauma = 0;
    this.shakeT = 0;
    this.fovPunch = 0;
    this.camPos = new THREE.Vector3(0, 18, 17);
    this.camLook = new THREE.Vector3(0, 0.5, 0);
    this.localSlot = 0;
    this.lastPhase = null;
    this.lastRound = 0;

    // Mira no chão
    const ringGeo = new THREE.RingGeometry(0.32, 0.42, 24).rotateX(-Math.PI / 2);
    this.reticle = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.6, 1.6, 1.6),
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    this.reticle.visible = false;
    stage.scene.add(this.reticle);
    const lineGeo = new THREE.PlaneGeometry(0.06, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    this.aimLine = new THREE.Mesh(
      lineGeo,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, depthWrite: false }),
    );
    this.aimLine.visible = false;
    stage.scene.add(this.aimLine);

    this.ctx = {
      posOf: (i) => (this.chars[i] ? this.chars[i].root.position : new THREE.Vector3()),
      playerOf: (i) => this.players[i],
      nationOf: (i) => this.players?.[i]?.nation ?? 'brasa',
    };
  }

  setup(players, localSlot) {
    this.teardown();
    this.players = players;
    this.localSlot = localSlot;
    this.chars = players.map((p) => {
      const c = buildCharacter(p.nation, p.style);
      this.stage.scene.add(c.root);
      return c;
    });
    this.visual = players.map(() => ({ x: 0, z: 0, face: 0, init: false }));
    this.hud.setup(players, localSlot);
    this.lastPhase = null;
    this.lastRound = 0;
    this.snapCamera = true;
    this.reticle.visible = true;
    this.aimLine.visible = true;
    const col = new THREE.Color(NATIONS[players[localSlot].nation].color);
    this.reticle.material.color.copy(col).multiplyScalar(1.8);
  }

  teardown() {
    this.field.group.visible = false;
    this.lastRune=null;
    this.frames = [];
    this.replay = null;
    this.cinema = 0;
    this.arena?.theme(0);
    this.stage.theme(0);
    if (this.arena) {
      PILLARS.forEach((_, k) => this.arena.setPillarAlpha(k, 1));
      this.pillarA = null;
    }
    for (const c of this.chars) c.dispose();
    this.chars = [];
    this.vfx.clear();
    this.hud.clearFloaters();
    this.reticle.visible = false;
    this.aimLine.visible = false;
  }

  addTrauma(v) {
    this.trauma = Math.min(1, this.trauma + v);
  }

  /** Processa os eventos da simulação. Retorna pedidos de "game feel" (hitstop/câmera lenta). */
  handleEvents(events, s) {
    const out = { hitstop: 0, slowmo: 0 };
    for (const ev of events) {
      this.vfx.handle(ev, this.ctx);
      const c = this.chars[ev.p];
      switch (ev.t) {
        case 'ultimate':
          this.fovPunch = 10;
          this.cinema = 1.3;
          this.hud.floater(ULT[s.players[ev.p].nation], new THREE.Vector3(ev.x, 3, ev.z), '#ffe297', 22, 1.6);
          this.vfx.shockwave(elementOf(NATIONS[s.players[ev.p].nation].abilities.basic.vfx), ev.x, ev.z, 6, 0.7);
          c.trigger('fire', 'special', ev.v);
          sfx(NATIONS[s.players[ev.p].nation].abilities.special.vfx);
          break;
        case 'parry':
        case 'rune':
        case 'emote': {
          const pos = this.ctx.posOf(ev.p).clone();
          pos.y = 3;
          this.hud.floater(ev.label || 'APAROU!', pos, '#ffe598', 24, 1.2);
          sfx(ev.t === 'parry' ? 'clash' : 'heal');
          break;
        }
        case 'cast':
          sfx('cast');
          break;
        case 'fire':
          c?.trigger('fire', ev.k, ev.v);
          sfx(ev.v);
          if (ev.v === 'quake') this.addTrauma(0.55);
          else if (ev.v === 'firenova') this.addTrauma(0.45);
          else if (ev.v === 'stonewall') this.addTrauma(0.2);
          if (ev.k === 'special' && ev.p === this.localSlot) this.fovPunch = Math.min(8, this.fovPunch + 4);
          break;
        case 'hit': {
          c?.trigger('hit');
          const big = ev.kb >= 9 || ev.dmg >= 13;
          sfx(big ? 'heavyhit' : 'hit');
          this.addTrauma(big ? 0.42 : 0.18);
          if (big) out.hitstop = Math.max(out.hitstop, 0.075);
          const pos = new THREE.Vector3(ev.x, 2.3, ev.z);
          const mine = ev.p === this.localSlot;
          this.hud.floater(String(ev.dmg), pos, mine ? '#ff9a7a' : '#fff3cc', big ? 30 : 22);
          if (ev.stun) this.hud.floater('ATORDOADO', pos.clone().setY(2.9), '#ffd75a', 16, 1.1);
          break;
        }
        case 'dodge':
          sfx('dodge');
          this.hud.floater('esquivou!', new THREE.Vector3(ev.x, 2.5, ev.z), '#9ff0e0', 16, 0.7);
          break;
        case 'dash':
          sfx('dash');
          break;
        case 'clash':
          sfx('clash');
          break;
        case 'heal': {
          sfx('heal');
          const p = this.ctx.posOf(ev.p);
          this.hud.floater(`+${ev.amt}`, new THREE.Vector3(p.x, 2.5, p.z), '#8ff0b0', 22);
          break;
        }
        case 'wallBreak':
          sfx('wallBreak');
          break;
        case 'impact':
          if (elementOf(ev.v) === 'earth') sfx('rock');
          break;
        case 'ko':
          if (this.frames.length > 3) {
            this.frames.push(structuredClone(s));
            this.replay = { t: -0.32, target: ev.p };
          }
          sfx('ko');
          this.addTrauma(0.8);
          this.fovPunch = 8;
          out.hitstop = 0.12;
          out.slowmo = 1.1;
          break;
        case 'fight':
          sfx('fight');
          this.hud.showBanner('LUTE!', '', '#ffd27a', 900);
          break;
        case 'roundEnd': {
          const w = ev.winner;
          const name = w >= 0 ? this.players[w].name : '';
          if (ev.reason === 'ko') this.hud.showBanner('K.O.!', w >= 0 ? `${name} vence o round` : '', '#ff9a6a', 520);
          else this.hud.showBanner('TEMPO!', w >= 0 ? `${name} vence o round` : 'Empate', '#cfe6ff', 2400);
          break;
        }
        default:
      }
    }
    return out;
  }

  update(s, dt, opts = {}) {
    if (!this.chars.length) return;
    if (s.phase === 'intro') {
      this.frames = [];
      this.replay = null;
    }
    if (s.phase === 'fight' && this.frames.at(-1)?.tick !== s.tick) {
      this.frames.push(structuredClone(s));
      while (this.frames[0].tick < s.tick - 48) this.frames.shift();
    }
    if (this.replay) this.replay.t += dt;
    if (this.replay?.t > 1.95) this.replay = null;
    const replay = this.replay?.t >= 0;
    if (replay) {
      const k = Math.min(1, this.replay.t / 1.7);
      s = this.frames[Math.floor(k * (this.frames.length - 1))];
    }
    document.getElementById('replay').hidden = !replay;
    this.stage.theme(s.arena);
    this.arena.theme(s.arena);
    this.field.update(s);
    const ext = replay ? 0 : (opts.ext ?? 0);

    // Faixa de início de round
    if (s.phase === 'intro' && (this.lastPhase !== 'intro' || this.lastRound !== s.round)) {
      const decisive = s.players.every((p) => p.wins === 1);
      this.hud.showBanner(`Round ${s.round}`, decisive ? 'Round decisivo' : '', '#eef2f4', 1500);
      sfx('count');
    }
    this.lastPhase = s.phase;
    this.lastRound = s.round;

    s.players.forEach((p, i) => {
      const c = this.chars[i];
      const v = this.visual[i];
      const tx = p.x;
      const tz = p.z;
      if (!v.init || Math.hypot(tx - v.x, tz - v.z) > 3) {
        v.x = tx;
        v.z = tz;
        v.face = p.face;
        v.init = true;
      }
      v.x = damp(v.x, tx, 28, dt);
      v.z = damp(v.z, tz, 28, dt);
      v.face = dampAngle(v.face, p.face, 22, dt);
      c.root.position.set(v.x, 0, v.z);
      c.root.scale.setScalar(1.15);
      c.root.rotation.y = v.face;
      const nat = NATIONS[p.nation];
      const sp = Math.hypot(p.vx, p.vz);
      const moveAng = Math.atan2(p.vx, p.vz) - p.face;
      const cast = p.cast;
      const castV = cast ? ability(p, cast.k).vfx : null;
      c.update(
        {
          guard: p.guard,
          speed: p.dashT > 0 ? 0 : sp / nat.speed,
          moveLocal: Math.atan2(Math.sin(moveAng), Math.cos(moveAng)),
          castK: cast ? cast.k : null,
          castP: cast ? 1 - cast.t / cast.total : 0,
          castV,
          dashing: p.dashT > 0,
          stun: p.stun,
          alive: p.alive,
          victory: (s.phase === 'roundEnd' || s.phase === 'end') && s.winner === i && p.alive,
          flash: p.flash,
          iframes: p.iframes,
          slow: p.slow,
        },
        dt,
      );
      if (this.players[i].style === 3 && sp > 1 && s.tick % 3 === 0)
        this.vfx.burst('air', v.x, 0.26, v.z, 2, 1, { glowOnly: true });
      this.vfx.ambient(v.x, v.z, p);
    });

    this.vfx.syncProjectiles(s.projs, dt, ext);
    this.vfx.syncWalls(s.walls);

    // Mira do jogador local
    const me = this.chars[this.localSlot];
    if (!replay && opts.aim && me && s.players[this.localSlot].alive) {
      this.reticle.visible = true;
      this.aimLine.visible = true;
      this.reticle.position.set(opts.aim.x, 0.03, opts.aim.z);
      this.reticle.rotation.y += dt * 1.5;
      const dx = opts.aim.x - me.root.position.x;
      const dz = opts.aim.z - me.root.position.z;
      const len = Math.min(Math.hypot(dx, dz), 9);
      this.aimLine.position.set(me.root.position.x, 0.03, me.root.position.z);
      this.aimLine.rotation.y = Math.atan2(dx, dz);
      this.aimLine.scale.z = Math.max(0.01, len - 0.5);
    } else {
      this.reticle.visible = false;
      this.aimLine.visible = false;
    }

    if (this.restorePillars && !replay) this.pillarA = null;
    this.restorePillars = replay;
    this.updateCamera(dt);
    const cam = this.stage.camera;
    if (this.cinema > 0) {
      this.cinema -= dt;
      cam.rotation.z += 0.065 * Math.sin(this.cinema * 2.42);
    }
    if (replay) {
      if (this.replay.t >= 1.7 && !this.replay.impact) {
        this.replay.impact = true;
        const hit = this.ctx.posOf(this.replay.target);
        this.vfx.burst(
          elementOf(NATIONS[s.players[1 - this.replay.target].nation].abilities.basic.vfx),
          hit.x,
          1,
          hit.z,
          35,
          6,
        );
        this.addTrauma(0.42);
        sfx('heavyhit');
      }
      const pos = this.ctx.posOf(this.replay.target),
        a = this.replay.t * 0.64;
      cam.position.set(pos.x + 8 * Math.cos(a), 6, pos.z - 8 * Math.sin(a));
      for (let j = 0; j < PILLARS.length; j++) this.arena.setPillarAlpha(j, 0.15);
      cam.lookAt(pos.x, 1, pos.z);
    }
    if (s.rune && this.lastRune !== s.rune)
      this.hud.floater('Runa · ' + s.rune, new THREE.Vector3(0, 2, 0), '#fff1b5', 17, 1.3);
    this.lastRune = s.rune;
    this.hud.update(s, dt);
  }

  /** Pilar entre a câmera e um lutador fica translúcido. */
  updatePillarFade(a, b, dt) {
    if (!this.arena) return;
    this.pillarA = this.pillarA || PILLARS.map(() => 1);
    PILLARS.forEach((p, i) => {
      let hide = false;
      for (const c of [a, b]) {
        const dz = p.z - c.z; // > 0: o pilar está mais perto da câmera que o lutador
        if (dz > -0.3 && dz < 4.8 && Math.abs(c.x - p.x) < p.r + 1.0) hide = true;
      }
      this.pillarA[i] = damp(this.pillarA[i], hide ? 0.28 : 1, 8, dt);
      this.arena.setPillarAlpha(i, this.pillarA[i]);
    });
  }

  updateCamera(dt) {
    const cam = this.stage.camera;
    const a = this.chars[0].root.position;
    const b = this.chars[1].root.position;
    const w = this.localSlot === 0 ? 0.56 : 0.44;
    const mx = a.x * w + b.x * (1 - w);
    const mz = a.z * w + b.z * (1 - w);
    // A câmera fica ao sul (+z) olhando para o norte: deixamos o centro descer mais para o sul,
    // senão quem vai para a parte de baixo da arena fica colado no rodapé (atrás da barra de habilidades).
    const cx = cam.aspect < 1 ? (a.x + b.x) / 2 : Math.max(-6, Math.min(6, mx));
    const cz = Math.max(-4.5, Math.min(8.5, mz));
    const sep = Math.hypot(a.x - b.x, (a.z - b.z) * 1.35);
    const zoom = Math.max(
      1 + Math.max(0, Math.min(0.4, (sep - 6) / 24)),
      (Math.abs(a.x - b.x) + 4) / (11 * cam.aspect),
    );
    const tx = cx;
    const ty = 14 * zoom;
    const tz = cz + 9.5 * zoom;
    if (this.snapCamera) {
      this.camPos.set(tx, ty, tz);
      this.camLook.set(cx, 0.8, cz + 0.9);
      this.snapCamera = false;
    }
    this.camPos.set(damp(this.camPos.x, tx, 4, dt), damp(this.camPos.y, ty, 4, dt), damp(this.camPos.z, tz, 4, dt));
    // Mira um pouco "abaixo" do centro: os lutadores sobem na tela e ficam longe do HUD de baixo.
    this.camLook.set(damp(this.camLook.x, cx, 5, dt), 0.8, damp(this.camLook.z, cz + 0.9, 5, dt));
    this.updatePillarFade(a, b, dt);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);

    // Tremor de câmera com trauma² (skill de game feel)
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * dt);
    this.shakeT += dt;
    if (this.trauma > 0) {
      const sh = this.trauma * this.trauma;
      const f = this.shakeT * 32;
      cam.position.x += MAX_OFFSET * sh * noise(f, 1);
      cam.position.y += MAX_OFFSET * sh * noise(f, 2);
      cam.rotation.z += MAX_ROLL * sh * noise(f, 3);
    }
    if (this.fovPunch > 0.01) {
      this.fovPunch *= Math.exp(-dt / 0.2);
    } else this.fovPunch = 0;
    const fov = this.stage.baseFov + this.fovPunch;
    if (Math.abs(cam.fov - fov) > 0.001) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}

function noise(t, seed) {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}
