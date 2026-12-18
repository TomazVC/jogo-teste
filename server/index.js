// Servidor multiplayer (Colyseus). Autoritativo: roda a simulação e só aceita "intenções" dos jogadores.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { FightRoom } from './FightRoom.js';
import { createStore, PID_RE } from './store.js';

const argPort = process.argv.find((a) => a.startsWith("--port="));
const PORT = Number(argPort?.split("=")[1]) || Number(process.env.PORT) || 2567;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '../dist');

let store = null;
try {
  store = await createStore();
  FightRoom.store = store;
} catch (e) {
  console.error('[ranking] banco indisponível, ranking desligado:', e.message);
}

const pidOf = (req) => (typeof req.query.pid === 'string' && PID_RE.test(req.query.pid) ? req.query.pid : null);
let boardCache = { at: 0, data: null };

const server = new Server({
  transport: new WebSocketTransport(),
  greet: false,
  express: (app) => {
    // Em produção (npm run jogar) o próprio servidor entrega o jogo.
    app.use(express.static(dist));
    app.get('/health', (_req, res) => res.json({ ok: true }));

    // Ranking (top 50) + a posição de quem pediu, se mandar o próprio id.
    app.get('/api/ranking', async (req, res) => {
      if (!store) return res.status(503).json({ error: 'ranking indisponível' });
      try {
        const pid = pidOf(req);
        if (!pid && Date.now() - boardCache.at < 5000) return res.json(boardCache.data);
        const data = await store.leaderboard(50, pid);
        if (!pid) boardCache = { at: Date.now(), data };
        res.json(data);
      } catch (e) {
        console.error('[ranking]', e.message);
        res.status(500).json({ error: 'erro ao ler ranking' });
      }
    });

    // Últimas partidas online de um jogador (o id fica só no navegador dele).
    app.get('/api/history', async (req, res) => {
      const pid = pidOf(req);
      if (!store || !pid) return res.json({ matches: [] });
      try {
        res.json({ matches: await store.history(pid, 20) });
      } catch (e) {
        console.error('[historico]', e.message);
        res.status(500).json({ error: 'erro ao ler histórico' });
      }
    });
  },
});

server.define('fight', FightRoom).filterBy(['mode']);

await server.listen(PORT, '0.0.0.0');

const ips = Object.values(os.networkInterfaces())
  .flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n.address);
console.log(`\n  Arena dos Elementos — servidor rodando na porta ${PORT}`);
console.log(`  Neste PC:        http://localhost:${PORT}`);
for (const ip of ips) console.log(`  Na rede local:   http://${ip}:${PORT}`);
console.log(`  Ranking salvo em: ${store ? store.kind() : 'desligado'}`);
console.log('');
