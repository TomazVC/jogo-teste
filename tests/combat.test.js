import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, snapshot, predict, emptyInput, BTN, TICK } from '../shared/sim.js';
import { NATION_IDS } from '../shared/nations.js';
import { createBot, botInput } from '../shared/bot.js';
import { advance, achievements } from '../shared/progress.js';
import { LocalMatch } from '../client/src/game/modes.js';

function fight(n = 'brasa', arena = 0, alt = false) {
  const s = createMatch([n, 'mare'], arena, [alt]);
  s.phase = 'fight';
  return s;
}
function run(s, n, b = 0, def = 0) {
  for (let j = 0; j < n; j++)
    step(s, [
      { ...emptyInput(), ax: 8, b },
      { ...emptyInput(), b: def },
    ]);
}
test('bloqueio reduz dano e carrega Domínio', () => {
  const s = fight();
  run(s, 1, BTN.basic, BTN.guard);
  run(s, 50, 0, BTN.guard);
  assert.equal(s.players[1].hp, 98);
  assert.ok(s.players.every((p) => p.power > 0));
});
test('aparar devolve o disparo', () => {
  const s = fight();
  run(s, 1, BTN.basic);
  run(s, 30);
  run(s, 12, 0, BTN.guard);
  run(s, 60);
  assert.equal(s.players[0].hp, 93);
  assert.equal(s.players[1].hp, 100);
});
for (const n of NATION_IDS) {
  test(n + ' · Domínio exige carga, acerta e expira', () => {
    const s = fight(n);
    run(s, 1, BTN.ult);
    assert.equal(s.zones.length, 0);
    s.players[0].power = 100;
    run(s, 1, BTN.ult);
    assert.equal(s.players[0].power, 0);
    run(s, 150);
    assert.ok(s.players[1].hp < 100);
    assert.equal(s.zones.length, 0);
    assert.equal(s.players[0].stats.hits, 1);
  });
  test(n + ' · especial alternativo', () => {
    const s = fight(n, 0, true);
    run(s, 1, BTN.special);
    run(s, 28);
    assert.ok(s.projs.length);
    assert.ok(s.players[0].cd.special > 0);
  });
}
test('runa central, fechamento e erupções', () => {
  const s = fight();
  s.players[0].hp = 65;
  s.players[0].x = 0;
  run(s, 490);
  assert.equal(s.players[0].hp, 83);
  run(s, 2100);
  assert.ok(s.radius < 14);
  const lava = fight('brasa', 1);
  run(lava, 460);
  assert.equal(lava.players[0].hp, 90);
});
test('previsão de 200 ms coincide com a simulação sem alterar o snapshot', () => {
  for (const arena of [0, 1, 2, 3]) {
    const s = fight('brasa', arena),
      base = structuredClone(snapshot(s)),
      orig = structuredClone(base);
    const history = Array.from({ length: 12 }, (_, i) => ({ ...emptyInput(), mx: 1, b: i === 4 ? BTN.dash : 0 }));
    const p = predict(base, 0, history);
    for (const cmd of history) step(s, [cmd, emptyInput()]);
    assert.deepEqual(base, orig);
    assert.equal(p.x, s.players[0].x);
  }
});
test('sobrevivência mantém Domínio e recupera 35 HP', () => {
  const m = new LocalMatch(['brasa', 'mare'], 'normal', ['A', 'B']);
  m.reset(1);
  m.s.players[0].hp = 40;
  m.s.players[0].power = 68;
  m.reset(2);
  assert.equal(m.s.goal, 1);
  assert.equal(m.s.players[0].hp, 75);
  assert.equal(m.s.players[0].power, 68);
  assert.equal(m.s.players[1].hp, 106);
});
test('conquistas e sequência', () => {
  let p;
  for (let i = 0; i < 10; i++) p = advance(p, 'mare', true, { taken: i, comeback: i === 2 });
  assert.ok(achievements(p).every((a) => a[1]));
  assert.equal(advance(p, 'brasa', false).best, 10);
});
test('16 confrontos entre bots nas quatro arenas', () => {
  for (let i = 0; i < 16; i++) {
    const s = createMatch([NATION_IDS[i % 4], NATION_IDS[i >> 2]], (i + (i >> 2)) % 4, [!!(i % 2), !!(i % 3)]);
    const bots = [createBot('normal', 81 + i), createBot('dificil', 32 + i)];
    for (let j = 0; j < 36000 && s.phase !== 'end'; j++)
      step(
        s,
        bots.map((b, k) => botInput(b, s, k, TICK)),
      );
    assert.equal(s.phase, 'end');
    for (const p of s.players) {
      assert.ok(Number.isFinite(p.x + p.z));
      assert.ok(p.stats.hits <= p.stats.shots);
    }
  }
});
