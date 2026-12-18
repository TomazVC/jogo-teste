// Modos de jogo: treino local contra o bot e partida online via Colyseus.
import { Client } from '@colyseus/sdk';
import { createMatch, step, TICK, predict } from '../../../shared/sim.js';
import { createBot, botInput } from '../../../shared/bot.js';

export class LocalMatch {
  constructor(nations, level, names, config = {}) {
    this.config = config;
    this.nations = nations;
    this.level = level;
    this.names = names;
    this.localSlot = 0;
    this.reset();
  }

  reset(wave = 0) {
    this.wave = wave;
    if (wave) {
      this.level = wave < 3 ? 'facil' : wave < 6 ? 'normal' : 'dificil';
      this.names[1] = 'Onda ' + wave;
    }
    const previous = this.s?.players[0];
    this.s = createMatch(this.nations, this.config.arena, [this.config.alt, wave % 2 === 0 && wave > 0]);
    if (wave) {
      this.s.goal = 1;
      const [me, bot] = this.s.players;
      bot.hp = bot.maxHp += 6 * (wave - 1);
      if (wave > 1) {
        me.hp = Math.min(me.maxHp, previous.hp + 35);
        me.power = previous.power;
      }
    }
    this.bot = createBot(this.level, (Date.now() & 0xffff) + 1);
    this.acc = 0;
    this.freeze = 0;
    this.slowmo = 0;
    this.paused = false;
  }

  get info() {
    return {
      players: this.nations.map((n, i) => ({
        nation: n,
        name: this.names[i],
        style: i ? 0 : this.config.style,
        alt: this.s.players[i].alt,
      })),
    };
  }

  /** Avança o tempo real dt; retorna os eventos gerados. */
  update(dt, input, feel) {
    const events = [];
    if (this.paused) return events;
    if (feel.hitstop) this.freeze = Math.max(this.freeze, feel.hitstop);
    if (feel.slowmo) this.slowmo = Math.max(this.slowmo, feel.slowmo);
    if (this.freeze > 0) {
      this.freeze -= dt;
      return events;
    }
    let scale = 1;
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      scale = 0.3;
    }
    this.acc = Math.min(this.acc + dt * scale, TICK * 6);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const inputs = [input.consume(), botInput(this.bot, this.s, 1, TICK)];
      events.push(...step(this.s, inputs, TICK));
    }
    return events;
  }
}

function endpoint() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Em desenvolvimento (Vite na 5173) o servidor fica na 2567; em produção, mesma origem.
  if (location.port === '5173') return `${proto}//${location.hostname}:2567`;
  return `${proto}//${location.host}`;
}

export class OnlineMatch {
  constructor(handlers) {
    this.h = handlers;
    this.room = null;
    this.s = null;
    this.events = [];
    this.localSlot = 0;
    this.snapAt = 0;
    this.sendAcc = 0;
    this.info = null;
    this.history = [];
    this.ping = 0;
  }

  async connect({ mode, code, nation, name, pid, ...config }) {
    const client = new Client(endpoint());
    const opts = {
      ...config,
      watch: mode === 'watch',
      nation,
      name,
      pid,
      mode: mode === 'quick' ? 'quick' : 'private',
    };
    let room;
    if (mode === 'quick') {
      const rooms = await fetch('/api/rooms?pid=' + pid).then((r) => r.json());
      const target = rooms.find((r) => r.eligible);
      if (target)
        try {
          room = await client.joinById(target.id, opts);
        } catch {}
      room ??= await client.create('fight', opts);
    } else if (mode === 'watch' || mode === 'seat') room = await client.joinById(code, opts);
    else if (mode === 'create') room = await client.create('fight', opts);
    else room = await client.joinById(code.trim().toUpperCase(), opts);
    this.room = room;
    this.client = client;

    room.onMessage('emote', (m) => this.events.push({ t: 'emote', ...m }));
    room.onMessage('position', (n) => this.h.position(n));
    room.onMessage('welcome', (m) => {
      this.watch = !!m.watch;
      this.localSlot = m.slot;
      this.h.onWelcome?.(m);
    });
    room.onMessage('start', (info) => {
      this.history = [];
      this.seq = 0;
      this.previous = null;
      this.sendAcc = 0;
      this.info = info;
      this.s = null;
      this.events = [];
      this.h.onStart?.(info);
    });
    room.onMessage('snap', (m) => {
      this.previous = this.s;
      this.s = m.s;
      this.history = this.history.filter((i) => i.seq > m.ack[this.localSlot]);
      this.snapAt = performance.now();
      if (m.e.length) this.events.push(...m.e);
    });
    room.onMessage('opponentLeft', (m) => this.h.onOpponentLeft?.(m));
    room.onMessage('opponentStatus', (m) => this.h.onOpponentStatus?.(m));
    room.onMessage('rematchVote', (m) => this.h.onRematchVote?.(m));
    room.onMessage('rating', (m) => this.h.onRating?.(m));
    room.onLeave((code) => {
      clearInterval(this.pingTimer);
      if (this.room === room) this.h.onLeave?.(code);
    });
    room.onError((code, msg) => this.h.onError?.(code, msg));
    this.pingTimer = setInterval(() => {
      try {
        room.ping((ms) => {
          this.ping = ms;
        });
      } catch {
        /* sem ping */
      }
    }, 2000);
    return room;
  }

  update(dt, input) {
    if (this.s) {
      this.display = { ...this.s, players: [...this.s.players] };
      const i = this.localSlot;
      this.sendAcc = Math.min(0.1, this.sendAcc + dt);
      if (!this.watch && this.room) {
        while (this.sendAcc >= TICK) {
          this.sendAcc -= TICK;
          const cmd = { ...input.consume(), seq: ++this.seq, matchId: this.info.matchId };
          this.room.send('input', cmd);
          this.history.push(cmd);
          if (this.history.length > 36) this.history.shift();
        }
        if (this.s.phase === 'fight') this.display.players[i] = predict(this.s, i, this.history);
      }
      if (this.previous?.round === this.s.round) {
        const t = Math.min(1, this.ext * 30);
        for (const p of this.s.players)
          if (this.watch || p.i !== i) {
            const prev = this.previous.players[p.i];
            this.display.players[p.i] = { ...p, x: prev.x + (p.x - prev.x) * t, z: prev.z + (p.z - prev.z) * t };
          }
      }
    }
    const ev = this.events;
    this.events = [];
    return ev;
  }

  /** Quanto tempo extrapolar a partir do último snapshot (suaviza 30 Hz -> tela). */
  get ext() {
    if (!this.snapAt) return 0;
    return Math.min(0.08, (performance.now() - this.snapAt) / 1000);
  }

  rematch() {
    this.room?.send('rematch');
  }

  async leave() {
    clearInterval(this.pingTimer);
    const r = this.room;
    this.room = null;
    if (r) {
      try {
        await r.leave(true);
      } catch {
        /* já saiu */
      }
    }
  }
}
