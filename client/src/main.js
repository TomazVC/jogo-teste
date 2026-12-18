// Ponto de entrada: telas, fluxo de jogo e laço principal.
import * as THREE from 'three';
import { createStage } from './render/stage.js';
import { buildArena } from './render/arena.js';
import { buildCharacter } from './render/characters.js';
import { Vfx, NATION_ELEMENT } from './render/vfx.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { FightView } from './game/view.js';
import { LocalMatch, OnlineMatch } from './game/modes.js';
import { community, career, finish } from './community.js';
import { ARENAS, ALTS, ULT, EMOTES } from '../../shared/nations.js';
import { unlockAudio, sfx, music } from './audio.js';
import { NATIONS, NATION_IDS } from '../../shared/nations.js';
import { BOT_LEVELS } from '../../shared/bot.js';
import { RankingScreen, playerId, recordTraining } from './ranking.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) {
    try {
      return localStorage.getItem(k) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sem armazenamento */
    }
  },
};

const stage = createStage($('app'));
const arena = buildArena(stage.scene);
const vfx = new Vfx(stage.scene);
const hud = new Hud(stage.camera);
const ranking = new RankingScreen(document.getElementById('ranking'));
const view = new FightView(stage, vfx, hud);
view.arena = arena;
const input = new Input(stage.renderer.domElement, stage.camera);

const S = {
  screen: 'menu',
  mode: null, // 'training' | 'online'
  nation: store.get('nation', 'brasa'),
  botLevel: store.get('botLevel', 'normal'),
  botNation: 'random',
  match: null,
  feel: { hitstop: 0, slowmo: 0 },
  resultShown: false,
  endT: 0,
  leaving: false,
  rematchSent: false,
};
if (!NATIONS[S.nation]) S.nation = 'brasa';
if (!BOT_LEVELS[S.botLevel]) S.botLevel = 'normal';

const social = community({ start: startOnline, select: goSelect, state: S });
$('quality').selectedIndex = Number(store.get('quality', matchMedia('(any-pointer: coarse)').matches ? '0' : '2'));
function settings() {
  stage.quality($('quality').selectedIndex);
  store.set('quality', $('quality').selectedIndex);
  for (const id of ['assist', 'soundtrack', 'virtual']) store.set(id, Number($(id).checked));
  document.body.classList.toggle('touch', $('virtual').checked || matchMedia('(any-pointer: coarse)').matches);
}
for (const id of ['assist', 'soundtrack', 'virtual'])
  $(id).checked = store.get(id, id === 'virtual' ? '0' : '1') === '1';
$('settings').onchange = settings;
settings();
$('full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
function config() {
  return {
    arena: Number(store.get('arena', 0)),
    style: Number(store.get('costume', 0)),
    alt: store.get('alt-' + S.nation, '0') === '1',
  };
}
// ---------- personagens da vitrine (menu / seleção) ----------
const showcase = {};
const SHOW_X = { brasa: -0.4, mare: 1.3, rocha: 3.0, vento: 4.7 };
for (const id of NATION_IDS) {
  const c = buildCharacter(id, config().style);
  c.root.position.set(SHOW_X[id], 0, 1.2);
  stage.scene.add(c.root);
  showcase[id] = c;
}
let showcaseT = 0;
let showcaseIdx = 0;

function setShowcaseVisible(on) {
  for (const id of NATION_IDS) showcase[id].root.visible = on;
}

// ---------- telas ----------
const SCREENS = ['menu', 'select', 'waiting', 'hud', 'pause', 'result', 'howto'];
function show(...ids) {
  for (const s of SCREENS) $(s).classList.toggle('active', ids.includes(s));
}
let toastT = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

function goMenu() {
  $('mode-online').classList.remove('invited');
  music(-1);
  clearInterval(S.search);
  clearTimeout(toastT);
  $('toast').classList.remove('show');
  input.reset();
  S.screen = 'menu';
  S.mode = null;
  input.enabled = false;
  view.teardown();
  setShowcaseVisible(true);
  for (const id of NATION_IDS) showcase[id].root.position.set(SHOW_X[id], 0, 1.2);
  show('menu');
}

function goSelect(mode) {
  S.mode = mode;
  $('select').scrollTop = 0;
  S.screen = 'select';
  $('select-title').textContent =
    mode === 'survival'
      ? 'Sobrevivência · recorde de ' + career.bestWave + ' ondas'
      : mode === 'training'
        ? 'Treino: escolha sua nação'
        : 'Online: escolha sua nação';
  $('mode-training').classList.toggle('active', mode !== 'online');
  $('bot-level').parentElement.hidden = mode === 'survival';
  $('bot-nation').parentElement.hidden = mode === 'survival';
  $('mode-online').classList.toggle('active', mode === 'online');
  $('online-status').textContent = '';
  $('online-status').classList.remove('err');
  renderCards();
  selectNation(S.nation, true);
  show('select');
}

// ---------- seleção de nação ----------
function renderCards() {
  const wrap = $('nation-cards');
  wrap.innerHTML = '';
  for (const id of NATION_IDS) {
    const n = NATIONS[id];
    const b = document.createElement('button');
    b.className = 'nation-card';
    b.dataset.nation = id;
    b.style.setProperty('--c', n.color);
    b.innerHTML = `<strong>${n.name}</strong><span>${n.element}</span>`;
    b.addEventListener('click', () => {
      sfx('ui');
      selectNation(id);
    });
    wrap.appendChild(b);
  }
}

function selectNation(id, silent = false) {
  S.nation = id;
  store.set('nation', id);
  for (const el of document.querySelectorAll('.nation-card')) el.classList.toggle('selected', el.dataset.nation === id);
  const n = NATIONS[id];
  const d = $('nation-detail');
  d.style.setProperty('--c', n.color);
  const bar = (label, v) =>
    `<div class="stat-row"><span>${label}</span><div class="stat-bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`;
  const ab = n.abilities;
  d.innerHTML = `
    <h3>${n.name}</h3>
    <p class="tag">Elemento: <b>${n.element}</b>. ${n.tagline}</p>
    ${bar('Vida', n.maxHp / 125)}
    ${bar('Velocidade', n.speed / 7.4)}
    ${bar('Esquiva', 0.75 / n.dashCd)}
    <div class="ab-list">
      <div class="ab-item"><kbd>Esq.</kbd><span>${ab.basic.name}</span></div>
      <div class="ab-item"><kbd>Dir.</kbd><span>${ab.heavy.name}</span></div>
      <div class="ab-item"><kbd>F</kbd><span>Defender / aparar</span></div>
      <div class="ab-item"><kbd>R</kbd><span>${ULT[id]}</span></div>
      <div class="ab-item"><kbd>Espaço</kbd><span>Esquiva</span></div>
    </div>
    <label class="field">Especial · Q<select id="alt"><option>${ab.special.name}</option><option>${ALTS[id].name}</option></select></label>
    <small class="hint" id="skill-info"></small>
    <label class="field">Arena do anfitrião<select id="arena">${ARENAS.map((n, i) => '<option>' + n + ' · ' + ['Clássica', 'Erupções', 'Inércia', 'Rajadas'][i] + '</option>').join('')}</select></label>
    <label class="field">Visual · ${career.wins} vitórias<select id="costume">${[
      'Original',
      'Roupa violeta',
      'Chapéu celeste',
      'Rastro de estrelas',
    ]
      .map((n, i) => {
        const k = [0, 1, 3, 5][i];
        return (
          '<option ' +
          (career.wins < k ? 'disabled' : '') +
          '>' +
          n +
          (career.wins < k ? ' · ' + k + ' vitórias' : '') +
          '</option>'
        );
      })
      .join('')}</select></label>`;
  $('alt').selectedIndex = Number(config().alt);
  $('arena').selectedIndex = config().arena;
  $('costume').selectedIndex = config().style;
  const describe = () => {
    const a = config().alt ? ALTS[id] : ab.special;
    const damage = (a.count > 1 ? a.count + ' × ' : '') + a.dmg + (a.multiHit ? ' por pulso' : '');
    $('skill-info').textContent =
      damage +
      ' de dano · ' +
      a.cd +
      ' s de recarga' +
      (a.heal
        ? ' · cura ' + a.heal
        : a.slow
          ? ' · lentidão'
          : a.stun
            ? ' · atordoa'
            : a.multiHit
              ? ' · atrai'
              : a.type === 'nova'
                ? ' · em área'
                : ' · à distância');
  };
  describe();
  $('alt').onchange = (e) => {
    store.set('alt-' + id, e.target.selectedIndex);
    describe();
  };
  const preview = () => {
    const i = config().arena;
    arena.theme(i);
    stage.theme(i);
  };
  preview();
  $('arena').onchange = (e) => {
    store.set('arena', e.target.selectedIndex);
    preview();
  };
  $('costume').onchange = (e) => {
    store.set('costume', e.target.selectedIndex);
    for (const n of NATION_IDS) {
      showcase[n].dispose();
      showcase[n] = buildCharacter(n, config().style);
      stage.scene.add(showcase[n].root);
    }
    selectNation(id, true);
  };
  // Vitrine: só a nação escolhida, no centro
  for (const nid of NATION_IDS) {
    const c = showcase[nid];
    c.root.visible = nid === id;
    c.root.position.set(0, 0, 0);
    c.root.rotation.y = 0;
  }
  if (!silent) {
    showcase[id].trigger('fire', 'special', 'x');
    vfx.burst(NATION_ELEMENT[id], 0, 1.2, 0, 30, 6);
    sfx(n.abilities.basic.vfx);
  }
}

function renderTrainingOptions() {
  const seg = $('bot-level');
  seg.innerHTML = '';
  for (const [k, v] of Object.entries(BOT_LEVELS)) {
    const b = document.createElement('button');
    b.textContent = v.label;
    b.classList.toggle('on', k === S.botLevel);
    b.addEventListener('click', () => {
      S.botLevel = k;
      store.set('botLevel', k);
      sfx('ui');
      renderTrainingOptions();
    });
    seg.appendChild(b);
  }
  const sel = $('bot-nation');
  if (!sel.options.length) {
    sel.add(new Option('Aleatória', 'random'));
    for (const id of NATION_IDS) sel.add(new Option(`${NATIONS[id].name} (${NATIONS[id].element})`, id));
    sel.addEventListener('change', () => {
      S.botNation = sel.value;
    });
  }
}
renderTrainingOptions();
$('player-name').value = store.get('name', '');

// ---------- iniciar partidas ----------
function enterFight(players, localSlot) {
  clearInterval(S.search);
  document.activeElement?.blur();
  input.reset();
  $('again-btn').hidden = false;
  $('queue').hidden = !S.match.watch;
  $('queue').textContent = 'Entrar na fila';
  $('queue').disabled = false;
  document.body.classList.toggle('watching', !!S.match.watch);
  S.screen = 'fight';
  S.resultShown = false;
  S.match.saved = false;
  S.endT = 0;
  S.rematchSent = false;
  S.rating = null;
  S.feel = { hitstop: 0, slowmo: 0 };
  setShowcaseVisible(false);
  view.setup(players, localSlot);
  input.enabled = true;
  hud.setNet(null);
  show('hud');
}

function startTraining() {
  let bn = S.mode === 'survival' ? 'random' : S.botNation;
  if (bn === 'random') bn = NATION_IDS[Math.floor(Math.random() * NATION_IDS.length)];
  const name = $('player-name').value.trim() || 'Você';
  const match = new LocalMatch([S.nation, bn], S.botLevel, [name, `Bot ${BOT_LEVELS[S.botLevel].label}`], config());
  if (S.mode === 'survival') match.reset(1);
  S.match = match;
  enterFight(match.info.players, 0);
}

async function startOnline(mode, invite) {
  const name = $('player-name').value.trim().slice(0, 16) || 'Jogador';
  store.set('name', name);
  const code = $('room-code').value.trim();
  const status = $('online-status');
  status.classList.remove('err');
  if (mode === 'join' && !code) {
    status.textContent = 'Digite o código da sala.';
    status.classList.add('err');
    return;
  }
  status.textContent = 'Conectando…';
  for (const b of document.querySelectorAll('#mode-online .btn')) b.disabled = true;
  S.leaving = false;
  const match = new OnlineMatch({
    onWelcome: (m) => {
      if (S.match !== match) return;
      if (S.leaving) return;
      S.screen = 'waiting';
      $('waiting-title').textContent = invite ? 'Convite enviado · aguardando…' : 'Aguardando oponente…';
      const priv = m.mode === 'private';
      $('waiting-code').hidden = !priv;
      $('copy-link-btn').hidden = !priv;
      $('waiting-code-value').textContent = m.roomId;
      S.inviteLink = `${location.origin}${location.pathname}?sala=${m.roomId}`;
      $('waiting-hint').textContent = priv
        ? 'Mande o link para o seu amigo (ou o código, para ele digitar em "Entrar").'
        : 'Procurando alguém na partida rápida. Peça para um amigo clicar em "Partida rápida" também.';
      show('waiting');
      clearInterval(S.search);
      if (mode === 'quick' && !m.watch) {
        $('waiting-hint').textContent = 'Buscando pontuação próxima. A faixa aumenta com o tempo.';
        S.search = setInterval(async () => {
          try {
            const list = await fetch('/api/rooms?pid=' + playerId()).then((r) => r.json());
            const own = list.find((r) => r.id === m.roomId);
            if (!own || S.match !== match || S.screen !== 'waiting' || match.info) return;
            const other = list.find((r) => r.eligible && r.created < own.created);
            if (other) {
              clearInterval(S.search);
              await match.leave();
              if (S.match !== match || S.leaving) return;
              startOnline('quick');
            }
          } catch {}
        }, 2500);
      }
    },
    position: (n) => {
      $('queue').textContent = 'Fila · ' + n;
    },
    onStart: (info) => {
      if (S.match !== match || S.leaving) return;
      $('result').classList.remove('active');
      enterFight(info.players, match.localSlot);
      if (match.watch) {
        toast('Assistindo · entre na fila para ocupar a próxima vaga');
        return;
      }
      toast(`Você é ${info.players[match.localSlot].name} (${NATIONS[info.players[match.localSlot].nation].element})`);
    },
    onOpponentLeft: (m) => {
      if (match.watch) {
        toast('Aguardando novo duelo…');
        return;
      }
      if (S.screen === 'fight' && m.forfeit) {
        showResult(true, 'O oponente saiu. Vitória por W.O.');
        $('again-btn').hidden = true;
      } else if (S.screen === 'fight') {
        toast('O oponente saiu da sala.');
        $('again-btn').hidden = true;
      }
    },
    onOpponentStatus: (m) => toast(m.connected ? 'Oponente reconectou.' : 'Oponente com problema de conexão…'),
    onRating: (m) => {
      const r = m.ratings?.[match.localSlot];
      if (!r) return;
      S.rating = r;
      if (S.resultShown) renderRating();
    },
    onRematchVote: (m) => {
      if (m.slot !== match.localSlot) toast('O oponente quer revanche!');
    },
    onLeave: () => {
      if (S.leaving || S.match !== match) return;
      toast('Conexão com o servidor perdida.');
      S.match = null;
      goMenu();
    },
    onError: (code, msg) => toast(`Erro de rede: ${msg || code}`),
  });
  S.match = match;
  try {
    await match.connect({ ...config(), invite, mode, code, nation: S.nation, name, pid: playerId() });
    if (S.match !== match) await match.leave();
  } catch (err) {
    if (S.match !== match) return;
    S.match = null;
    if (S.screen === 'waiting') goSelect('online');
    status.classList.add('err');
    const m = String(err?.message || err);
    status.textContent =
      mode === 'join'
        ? 'Não achei essa sala. Confira o código (ou a partida já começou).'
        : `Não foi possível conectar ao servidor. Ele está rodando? (${m})`;
  } finally {
    for (const b of document.querySelectorAll('#mode-online .btn')) b.disabled = false;
  }
}

async function quitToMenu() {
  clearInterval(S.search);
  if (S.match instanceof OnlineMatch) {
    S.leaving = true;
    await S.match.leave();
  }
  S.match = null;
  $('again-btn').hidden = false;
  goMenu();
}

function renderRating() {
  const el = $('result-rating');
  const r = S.match instanceof OnlineMatch ? S.rating : null;
  el.hidden = !r;
  if (!r) return;
  el.className = `rating-chip ${r.delta >= 0 ? 'up' : 'down'}`;
  el.innerHTML = `<b>${r.delta >= 0 ? '+' : ''}${r.delta}</b> pontos no ranking <span>· agora ${r.rating}</span>`;
}

function showResult(won, sub) {
  S.resultShown = true;
  const rival = S.match.info.players[1 - S.match.localSlot];
  $('friend-btn').hidden = !rival.key;
  $('friend-btn').onclick = () => social.opponent(rival);
  input.enabled = false;
  $('result-title').textContent = won ? 'Vitória!' : 'Derrota';
  $('result-title').style.color = won ? '#ffd27a' : '#cfd8e0';
  $('result-sub').textContent = sub;
  const online = S.match instanceof OnlineMatch;
  const btn = $('again-btn');
  btn.textContent = online ? 'Revanche' : 'Jogar de novo';
  btn.disabled = false;
  renderRating();
  sfx(won ? 'win' : 'lose');
  show('hud', 'result');
}

// ---------- botões ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  unlockAudio();
  const a = el.dataset.action;
  if (a !== 'copy-code') sfx('ui');
  switch (a) {
    case 'pause':
      pause();
      break;
    case 'settings':
      $('settings').showModal();
      break;
    case 'survival':
      goSelect('survival');
      break;
    case 'profile':
      social.profile();
      break;
    case 'rooms':
      social.rooms();
      break;
    case 'balance':
      social.balance();
      break;
    case 'training':
      goSelect('training');
      break;
    case 'online':
      goSelect('online');
      break;
    case 'howto':
      $('howto').classList.add('active');
      break;
    case 'close-howto':
      $('howto').classList.remove('active');
      break;
    case 'back':
      quitToMenu();
      break;
    case 'start-training':
      startTraining();
      break;
    case 'quick':
      startOnline('quick');
      break;
    case 'create':
      startOnline('create');
      break;
    case 'join':
      startOnline('join');
      break;
    case 'cancel-wait':
      quitToMenu();
      break;
    case 'copy-code':
      navigator.clipboard?.writeText($('waiting-code-value').textContent).then(
        () => toast('Código copiado!'),
        () => toast('Copie o código manualmente.'),
      );
      break;
    case 'copy-link':
      navigator.clipboard?.writeText(S.inviteLink || '').then(
        () => toast('Link copiado! Mande para seu amigo.'),
        () => toast(S.inviteLink),
      );
      break;
    case 'ranking':
      ranking.open();
      break;
    case 'close-ranking':
      ranking.close();
      break;
    case 'resume':
      resume();
      break;
    case 'quit':
      quitToMenu();
      break;
    case 'again':
      if (S.match instanceof LocalMatch) {
        S.match.reset(S.match.wave ? 1 : 0);
        enterFight(S.match.info.players, 0);
      } else if (S.match instanceof OnlineMatch) {
        S.match.rematch();
        el.disabled = true;
        el.textContent = 'Aguardando oponente…';
      }
      break;
    default:
  }
});
$('queue').onclick = () => {
  S.match.room.send('queue');
  $('queue').disabled = true;
};
function emote(i) {
  const m = S.match;
  if (!m || m.watch || S.screen !== 'fight' || S.resultShown) return;
  if (m.room) m.room.send('emote', i);
  else view.handleEvents([{ t: 'emote', label: EMOTES[i], p: 0 }], m.s);
}
document.querySelectorAll('[data-emote]').forEach((el) => (el.onclick = () => emote(+el.dataset.emote)));
window.addEventListener('pointerdown', unlockAudio, { once: false });
window.addEventListener('keydown', (e) => {
  unlockAudio();
  if (/^Digit[123]$/.test(e.code) && !e.repeat) emote(Number(e.key) - 1);
  if (e.code === 'Escape') {
    if ($('howto').classList.contains('active')) {
      $('howto').classList.remove('active');
      return;
    }
    if (S.screen === 'fight' && !S.resultShown) {
      if ($('pause').classList.contains('active')) resume();
      else pause();
    }
  }
});

function pause() {
  input.reset();
  $('pause').querySelector('h2').textContent = S.match.room ? 'Online · luta em curso' : 'Pausado';
  if (S.match instanceof LocalMatch) S.match.paused = true;
  input.enabled = false;
  show('hud', 'pause');
}
function resume() {
  if (S.match instanceof LocalMatch) S.match.paused = false;
  input.enabled = true;
  show('hud');
}

// ---------- laço principal ----------
let last = performance.now();
let elapsed = 0;
const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const look = new THREE.Vector3(0, 1.2, 0);

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;
  arena.update(elapsed);

  const m = S.match;
  if (S.screen === 'fight' && m) {
    input.updateAim(m.s, m.localSlot);
    if (m.s) {
      music($('soundtrack').checked && !m.paused && !S.resultShown ? m.s.arena : -1);
      for (const b of document.querySelectorAll('[data-btn]')) {
        const p = m.s.players[m.localSlot],
          k = b.dataset.btn;
        b.style.opacity = p.cd[k] > 0 || (k === 'ult' && p.power < 100) ? 0.55 : 1;
      }
    }
    if (m instanceof LocalMatch) {
      const events = m.update(dt, input, S.feel);
      S.feel = view.handleEvents(events, m.s);
      view.update(m.s, dt, { ext: 0, aim: input.aim });
      checkEnd(m.s, 0, dt);
    } else if (m.s) {
      const events = m.update(dt, input);
      view.handleEvents(events, m.s);
      view.update(m.display, dt, { ext: m.ext, aim: m.watch ? null : input.aim });
      hud.setNet(`ping ${Math.round(m.ping)} ms`);
      if (!m.watch && !m.saved && m.s.phase === 'end') {
        finish(m.s.players[m.localSlot], m.s.matchWinner === m.localSlot, 0, toast);
        m.saved = true;
      }
      if (!m.watch) checkEnd(m.s, m.localSlot, dt);
    }
  } else {
    updateMenuCamera(dt);
    updateShowcase(dt);
    if (m instanceof OnlineMatch && m.room) m.update(dt, input); // mantém a sala viva na espera
  }
  vfx.update(dt);
  stage.render();
}

function checkEnd(s, localSlot, dt) {
  if (s.phase !== 'end' || S.resultShown) return;
  S.endT += dt;
  if (S.endT < 1.4) return;
  const won = s.matchWinner === localSlot;
  const m = S.match;
  if (!m.saved) finish(s.players[localSlot], won, m.wave, toast);
  if (m.wave) {
    if (!won) {
      showResult(false, 'Ondas vencidas · ' + (m.wave - 1) + '   /   Recorde · ' + career.bestWave);
      return;
    }
    m.nations[1] = NATION_IDS[(NATION_IDS.indexOf(m.nations[1]) + 1) % 4];
    m.reset(m.wave + 1);
    enterFight(m.info.players, 0);
    toast('Onda ' + m.wave + ' · +35 de vida');
    return;
  }
  const a = s.players[localSlot].wins;
  const b = s.players[1 - localSlot].wins;
  if (S.match instanceof LocalMatch) {
    const ps = S.match.info.players;
    recordTraining({
      won,
      nation: ps[0].nation,
      opponent: { name: ps[1].name, nation: ps[1].nation },
      score: [a, b],
      level: `Bot ${BOT_LEVELS[S.botLevel].label}`,
    });
  }
  showResult(won, won ? `Você venceu por ${a} a ${b}.` : `Você perdeu por ${a} a ${b}.`);
}

function updateMenuCamera(dt) {
  const cam = stage.camera;
  if (S.screen === 'select') {
    camTarget.set(0.2, 2.1, 6.4);
    lookTarget.set(0, 1.15, 0);
  } else {
    camTarget.set(Math.sin(elapsed * 0.12) * 1.5 + 1.0, 3.6 + Math.sin(elapsed * 0.2) * 0.3, 11.5);
    lookTarget.set(-0.75, 1.5, 0);
    if(cam.aspect<1.35){
      camTarget.z=13.5/Math.max(.52,cam.aspect);
      lookTarget.x=cam.aspect<.9?2.15:.15;
    }
  }
  const k = 1 - Math.exp(-3 * dt);
  cam.position.lerp(camTarget, k);
  look.lerp(lookTarget, k);
  cam.lookAt(look);
  if (cam.fov !== stage.baseFov) {
    cam.fov = stage.baseFov;
    cam.updateProjectionMatrix();
  }
}

function updateShowcase(dt) {
  showcaseT -= dt;
  if (showcaseT <= 0) {
    showcaseT = 2.2;
    const id = S.screen === 'select' ? S.nation : NATION_IDS[showcaseIdx++ % NATION_IDS.length];
    const c = showcase[id];
    if (c.root.visible) {
      c.trigger('fire', 'basic', 'x');
      const p = c.root.position;
      vfx.burst(NATION_ELEMENT[id], p.x + 0.25, 1.3, p.z + 0.5, 14, 3, { glowOnly: true });
    }
  }
  for (const id of NATION_IDS) {
    const c = showcase[id];
    if (!c.root.visible) continue;
    if (S.screen === 'select') c.root.rotation.y = Math.sin(elapsed * 0.6) * 0.35;
    else c.root.rotation.y = -0.25 + Math.sin(elapsed * 0.5 + SHOW_X[id]) * 0.1;
    c.update({ speed: 0, moveLocal: 0, castK: null, alive: true, stun: 0, flash: 0, iframes: 0, slow: 0 }, dt);
  }
}

goMenu();

// Link de convite: ?sala=CODIGO abre direto o online com o código preenchido.
{
  const sala = new URLSearchParams(location.search).get('sala');
  if (sala && /^[A-Za-z0-9]{4,12}$/.test(sala)) {
    goSelect('online');
    $('room-code').value = sala.toUpperCase();
    $('mode-online').classList.add('invited');
    toast(`Convite para a sala ${sala.toUpperCase()}: escolha sua nação e clique em "Entrar".`);
    history.replaceState(null, '', location.pathname);
  }
}
requestAnimationFrame(frame);

// Ganchos para testes automatizados
window.__arena = {
  S,
  stage,
  view,
  vfx,
  ranking,
  startTraining: () => {
    goSelect('training');
    startTraining();
  },
  goMenu,
};
