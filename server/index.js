// Servidor multiplayer (Colyseus). Autoritativo: roda a simulação e só aceita "intenções" dos jogadores.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { FightRoom } from './FightRoom.js';

const argPort = process.argv.find((a) => a.startsWith("--port="));
const PORT = Number(argPort?.split("=")[1]) || Number(process.env.PORT) || 2567;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '../dist');

const server = new Server({
  transport: new WebSocketTransport(),
  greet: false,
  express: (app) => {
    // Em produção (npm run jogar) o próprio servidor entrega o jogo.
    app.use(express.static(dist));
    app.get('/health', (_req, res) => res.json({ ok: true }));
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
console.log('');
