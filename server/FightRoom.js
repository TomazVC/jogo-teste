import { Room } from '@colyseus/core';
import { createMatch, step, snapshot, sanitizeInput, emptyInput, TICK, WINS_NEEDED } from '../shared/sim.js';
import { NATION_IDS } from '../shared/nations.js';
import { PID_RE } from './store.js';

// Códigos curtos e fáceis de ditar (sem 0/O, 1/I/L).
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const activeCodes = new Set();
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!activeCodes.has(c)) { activeCodes.add(c); return c; }
  }
}

const SNAP_EVERY = 2; // 60 Hz de simulação, 30 Hz de snapshots
const MAX_INPUTS_PER_SEC = 90;

export class FightRoom extends Room {
  /** Definido em index.js (ranking/histórico). */
  static store = null;
  maxClients = 2;

  onCreate(options) {
    this.mode = options?.mode === 'private' ? 'private' : 'quick';
    if (this.mode === 'private') {
      this.setPrivate(true);
      this.code = newCode();
      this.roomId = this.code;
    }
    this.setMetadata({ mode: this.mode });
    this.setPatchRate(null); // sem Schema: enviamos snapshots próprios
    this.slots = [null, null];
    this.sim = null;
    this.pendingEvents = [];
    this.tickCount = 0;

    this.onMessage('input', (client, raw) => {
      const slot = this.slotOf(client);
      if (!slot) return;
      // Limite simples contra spam.
      const now = Date.now();
      if (now - slot.windowStart > 1000) { slot.windowStart = now; slot.msgCount = 0; }
      if (++slot.msgCount > MAX_INPUTS_PER_SEC) return;
      const inp = sanitizeInput(raw);
      // Botões ficam "travados" até o próximo passo consumir, para não perder cliques rápidos.
      slot.input = { ...inp, b: inp.b | slot.input.b };
      slot.held = inp.b;
    });

    this.onMessage('rematch', (client) => {
      const slot = this.slotOf(client);
      if (!slot || !this.sim || this.sim.phase !== 'end') return;
      slot.rematch = true;
      this.broadcast('rematchVote', { slot: slot.index });
      if (this.slots.every((s) => s && s.rematch)) this.startMatch();
    });

    this.lastTime = performance.now();
    this.setSimulationInterval(() => {
      const now = performance.now();
      const dt = now - this.lastTime;
      this.lastTime = now;
      this.tick(dt);
    }, 1000 / 60);
  }

  onDispose() {
    if (this.code) activeCodes.delete(this.code);
  }

  onJoin(client, options) {
    const index = this.slots[0] ? 1 : 0;
    const nation = NATION_IDS.includes(options?.nation) ? options.nation : NATION_IDS[0];
    const name = String(options?.name ?? '').replace(/[<>]/g, '').trim().slice(0, 16) || `Jogador ${index + 1}`;
    const pid = typeof options?.pid === 'string' && PID_RE.test(options.pid) ? options.pid : null;
    this.slots[index] = {
      index, sessionId: client.sessionId, nation, name, pid,
      input: emptyInput(), held: 0, rematch: false, windowStart: 0, msgCount: 0, connected: true,
    };
    client.send('welcome', { slot: index, roomId: this.roomId, mode: this.mode });
    if (this.slots[0] && this.slots[1]) {
      this.lock();
      this.startMatch();
    }
  }

  async onDrop(client) {
    const slot = this.slotOf(client);
    if (!slot) return;
    slot.connected = false;
    slot.input = emptyInput();
    this.broadcast('opponentStatus', { slot: slot.index, connected: false }, { except: client });
    try {
      await this.allowReconnection(client, 20);
    } catch {
      // tempo esgotado: onLeave cuida do resto
    }
  }

  onReconnect(client) {
    const slot = this.slotOf(client);
    if (!slot) return;
    slot.connected = true;
    this.broadcast('opponentStatus', { slot: slot.index, connected: true }, { except: client });
    client.send('welcome', { slot: slot.index, roomId: this.roomId, mode: this.mode });
    if (this.sim) client.send('start', this.matchInfo());
  }

  onLeave(client) {
    const slot = this.slotOf(client);
    if (!slot) return;
    this.slots[slot.index] = null;
    const inMatch = this.sim && this.sim.phase !== 'end';
    // Abandonar no meio da luta conta como derrota (só depois que a luta começou de fato).
    const other = this.slots[1 - slot.index];
    if (inMatch && other && (this.sim.round > 1 || this.sim.phase !== 'intro')) {
      const score = [0, 0];
      score[other.index] = WINS_NEEDED;
      score[slot.index] = this.sim.players[slot.index].wins;
      const ordered = [];
      ordered[slot.index] = slot;
      ordered[other.index] = other;
      this.record(ordered, other.index, score, true);
    }
    this.broadcast('opponentLeft', { slot: slot.index, forfeit: !!inMatch });
    this.sim = null;
    this.unlock();
  }

  slotOf(client) {
    return this.slots.find((s) => s && s.sessionId === client.sessionId) || null;
  }

  matchInfo() {
    return { players: this.slots.map((s) => ({ name: s.name, nation: s.nation })) };
  }

  /** Salva o resultado no ranking e avisa os jogadores quantos pontos ganharam/perderam. */
  record(slots, winner, score, forfeit) {
    const store = FightRoom.store;
    if (!store || this.recorded) return;
    this.recorded = true;
    const [a, b] = slots;
    if (!a.pid || !b.pid || a.pid === b.pid) return; // sem id ou jogando contra si mesmo: não conta
    const duration = Math.round(this.tickCount * TICK);
    store.recordMatch({
      players: slots.map((s) => ({ id: s.pid, name: s.name, nation: s.nation })),
      winner, score, duration, forfeit,
    }).then((res) => {
      if (!this.clients.length) return;
      this.broadcast('rating', { ratings: res });
    }).catch((e) => console.error('[ranking] falha ao salvar partida:', e.message));
  }

  startMatch() {
    this.recorded = false;
    this.tickCount = 0;
    for (const s of this.slots) { s.rematch = false; s.input = emptyInput(); s.held = 0; }
    this.sim = createMatch(this.slots.map((s) => s.nation));
    this.pendingEvents = [];
    this.broadcast('start', this.matchInfo());
  }

  tick(deltaMs) {
    if (!this.sim || !this.slots[0] || !this.slots[1]) { this.acc = 0; return; }
    // Passo fixo de 1/60 s independente da precisão do timer do sistema.
    this.acc = Math.min((this.acc || 0) + deltaMs / 1000, TICK * 8);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const inputs = this.slots.map((s) => s.input);
      const ev = step(this.sim, inputs, TICK);
      for (const s of this.slots) s.input = { ...s.input, b: s.held };
      if (ev.length) this.pendingEvents.push(...ev);
      this.tickCount++;
      if (this.sim.phase === 'end' && !this.recorded) {
        this.record(this.slots, this.sim.matchWinner, this.sim.players.map((p) => p.wins), false);
      }
      if (this.tickCount % SNAP_EVERY === 0) {
        this.broadcast('snap', { s: snapshot(this.sim), e: this.pendingEvents });
        this.pendingEvents = [];
      }
    }
  }
}
