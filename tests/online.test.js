import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import { createStore, publicId } from '../server/store.js';

async function until(check) {
  for (let n = 0; n < 100; n++) {
    if (await check()) return;
    await wait(50);
  }
  throw Error('Tempo esgotado: ' + check.toString());
}
test('perfil, telemetria, espectadores, fila e convites privados', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'arena-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const players = ['mare', 'vento'].map((nation) => ({
    nation,
    id: randomUUID(),
    name: nation,
    stats: { taken: 0, shots: 2, hits: 1 },
  }));
  const old = process.env;
  process.env = { ...old, DATABASE_URL: '', ARENA_DATA: dir };
  const store = await createStore();
  process.env = old;
  await store.recordMatch({ players, winner: 0, score: [2, 0], duration: 56 });
  await until(async () => {
    try {
      await access(join(dir, 'ranking.json'));
      return true;
    } catch {
      return false;
    }
  });
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  await once(probe, 'close');
  const child = spawn(process.execPath, ['server/index.js', '--port=' + port], {
    env: { ...old, DATABASE_URL: '', ARENA_DATA: dir },
    windowsHide: true,
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });
  const base = '127.0.0.1:' + port;
  const get = (path) => fetch('http://' + base + '/api/' + path).then((r) => r.json());
  await until(() => get('rooms').catch(() => false));
  const profile = await get('profile/' + publicId(players[0].id));
  assert.equal(profile.stats.hits, 1);
  assert.equal(profile.id, undefined);
  assert.equal((await get('balance')).mare.wins, 1);
  const client = new Client('ws://' + base);
  function listen(room) {
    const state = { room };
    room.onMessage('*', (key, data) => {
      state[key] = data;
    });
    return state;
  }
  const a = listen(await client.create('fight', { pid: players[0].id, mode: 'quick', nation: 'mare' }));
  await until(() => a.welcome);
  const rooms = await get('rooms?pid=' + players[1].id);
  assert.equal(rooms[0].eligible, true);
  assert.equal(rooms[0].elo, 1016);
  const b = listen(await client.joinById(a.room.roomId, { pid: players[1].id }));
  const c = listen(await client.joinById(a.room.roomId, { pid: randomUUID(), watch: true }));
  await until(() => c.snap);
  assert.equal(c.welcome.watch, true);
  c.room.send('queue');
  b.room.send('emote', 0);
  await until(() => c.position === 1 && c.emote);
  assert.equal(c.emote.label, 'GG');
  await a.room.leave();
  await until(() => c.start.matchId === 2);
  assert.equal(c.welcome.slot, 0);
  assert.equal(c.welcome.watch, undefined);
  await b.room.leave();
  await c.room.leave();
  const priv = listen(
    await client.create('fight', { mode: 'private', pid: players[0].id, invite: publicId(players[1].id) }),
  );
  await until(() => priv.welcome);
  assert.equal((await get('invites?pid=' + players[1].id)).code, priv.room.roomId);
  assert.ok(!(await get('rooms')).some((r) => r.id === priv.room.roomId));
  await priv.room.leave();
});
