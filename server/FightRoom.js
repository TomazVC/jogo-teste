import { Room } from '@colyseus/core';
import { createMatch, step, snapshot, sanitizeInput, emptyInput, TICK } from '../shared/sim.js';
import { NATION_IDS } from '../shared/nations.js';

const SNAP_EVERY = 2; // 60 Hz de simulação, 30 Hz de snapshots
const MAX_INPUTS_PER_SEC = 90;

export class FightRoom extends Room {
  maxClients = 2;

  onCreate(options) {
    this.mode = options?.mode === 'private' ? 'private' : 'quick';
    if (this.mode === 'private') this.setPrivate(true);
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

  onJoin(client, options) {
    const index = this.slots[0] ? 1 : 0;
    const nation = NATION_IDS.includes(options?.nation) ? options.nation : NATION_IDS[0];
    const name = String(options?.name ?? '').replace(/[<>]/g, '').trim().slice(0, 16) || `Jogador ${index + 1}`;
    this.slots[index] = {
      index, sessionId: client.sessionId, nation, name,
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

  startMatch() {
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
      if (this.tickCount % SNAP_EVERY === 0) {
        this.broadcast('snap', { s: snapshot(this.sim), e: this.pendingEvents });
        this.pendingEvents = [];
      }
    }
  }
}
