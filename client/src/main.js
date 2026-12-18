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
import { unlockAudio, sfx } from './audio.js';
import { NATIONS, NATION_IDS } from '../../shared/nations.js';
import { BOT_LEVELS } from '../../shared/bot.js';
import { RankingScreen, playerId, recordTraining } from './ranking.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } },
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

// ---------- personagens da vitrine (menu / seleção) ----------
const showcase = {};
const SHOW_X = { brasa: -0.4, mare: 1.3, rocha: 3.0, vento: 4.7 };
for (const id of NATION_IDS) {
  const c = buildCharacter(id);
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
  S.screen = 'select';
  $('select-title').textContent = mode === 'training' ? 'Treino: escolha sua nação' : 'Online: escolha sua nação';
  $('mode-training').classList.toggle('active', mode === 'training');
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
    b.addEventListener('click', () => { sfx('ui'); selectNation(id); });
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
  const bar = (label, v) => `<div class="stat-row"><span>${label}</span><div class="stat-bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`;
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
      <div class="ab-item"><kbd>Q</kbd><span>${ab.special.name}</span></div>
      <div class="ab-item"><kbd>Espaço</kbd><span>Esquiva</span></div>
    </div>`;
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
    b.addEventListener('click', () => { S.botLevel = k; store.set('botLevel', k); sfx('ui'); renderTrainingOptions(); });
    seg.appendChild(b);
  }
  const sel = $('bot-nation');
  if (!sel.options.length) {
    sel.add(new Option('Aleatória', 'random'));
    for (const id of NATION_IDS) sel.add(new Option(`${NATIONS[id].name} (${NATIONS[id].element})`, id));
    sel.addEventListener('change', () => { S.botNation = sel.value; });
  }
}
renderTrainingOptions();
$('player-name').value = store.get('name', '');

// ---------- iniciar partidas ----------
function enterFight(players, localSlot) {
  S.screen = 'fight';
  S.resultShown = false;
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
  let bn = S.botNation;
  if (bn === 'random') bn = NATION_IDS[Math.floor(Math.random() * NATION_IDS.length)];
  const name = $('player-name').value.trim() || 'Você';
  const match = new LocalMatch([S.nation, bn], S.botLevel, [name, `Bot ${BOT_LEVELS[S.botLevel].label}`]);
  S.match = match;
  enterFight(match.info.players, 0);
}

async function startOnline(mode) {
  const name = $('player-name').value.trim().slice(0, 16) || 'Jogador';
  store.set('name', name);
  const code = $('room-code').value.trim();
  const status = $('online-status');
  status.classList.remove('err');
  if (mode === 'join' && !code) { status.textContent = 'Digite o código da sala.'; status.classList.add('err'); return; }
  status.textContent = 'Conectando…';
  for (const b of document.querySelectorAll('#mode-online .btn')) b.disabled = true;
  S.leaving = false;
  const match = new OnlineMatch({
    onWelcome: (m) => {
      if (S.screen === 'fight') return;
      S.screen = 'waiting';
      $('waiting-title').textContent = 'Aguardando oponente…';
      const priv = m.mode === 'private';
      $('waiting-code').hidden = !priv;
      $('copy-link-btn').hidden = !priv;
      $('waiting-code-value').textContent = m.roomId;
      S.inviteLink = `${location.origin}${location.pathname}?sala=${m.roomId}`;
      $('waiting-hint').textContent = priv
        ? 'Mande o link para o seu amigo (ou o código, para ele digitar em "Entrar").'
        : 'Procurando alguém na partida rápida. Peça para um amigo clicar em "Partida rápida" também.';
      show('waiting');
    },
    onStart: (info) => {
      $('result').classList.remove('active');
      enterFight(info.players, match.localSlot);
      toast(`Você é ${info.players[match.localSlot].name} (${NATIONS[info.players[match.localSlot].nation].element})`);
    },
    onOpponentLeft: (m) => {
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
      if (S.leaving) return;
      toast('Conexão com o servidor perdida.');
      S.match = null;
      goMenu();
    },
    onError: (code, msg) => toast(`Erro de rede: ${msg || code}`),
  });
  S.match = match;
  try {
    await match.connect({ mode, code, nation: S.nation, name, pid: playerId() });
  } catch (err) {
    S.match = null;
    status.classList.add('err');
    const m = String(err?.message || err);
    status.textContent = mode === 'join'
      ? 'Não achei essa sala. Confira o código (ou a partida já começou).'
      : `Não foi possível conectar ao servidor. Ele está rodando? (${m})`;
  } finally {
    for (const b of document.querySelectorAll('#mode-online .btn')) b.disabled = false;
  }
}

async function quitToMenu() {
  if (S.match instanceof OnlineMatch) { S.leaving = true; await S.match.leave(); }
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
    case 'training': goSelect('training'); break;
    case 'online': goSelect('online'); break;
    case 'howto': $('howto').classList.add('active'); break;
    case 'close-howto': $('howto').classList.remove('active'); break;
    case 'back': goMenu(); break;
    case 'start-training': startTraining(); break;
    case 'quick': startOnline('quick'); break;
    case 'create': startOnline('create'); break;
    case 'join': startOnline('join'); break;
    case 'cancel-wait': quitToMenu(); break;
    case 'copy-code':
      navigator.clipboard?.writeText($('waiting-code-value').textContent).then(() => toast('Código copiado!'), () => toast('Copie o código manualmente.'));
      break;
    case 'copy-link':
      navigator.clipboard?.writeText(S.inviteLink || '').then(() => toast('Link copiado! Mande para seu amigo.'), () => toast(S.inviteLink));
      break;
    case 'ranking': ranking.open(); break;
    case 'close-ranking': ranking.close(); break;
    case 'resume': resume(); break;
    case 'quit': quitToMenu(); break;
    case 'again':
      if (S.match instanceof LocalMatch) {
        S.match.reset();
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
window.addEventListener('pointerdown', unlockAudio, { once: false });
window.addEventListener('keydown', (e) => {
  unlockAudio();
  if (e.code === 'Escape') {
    if ($('howto').classList.contains('active')) { $('howto').classList.remove('active'); return; }
    if (S.screen === 'fight' && !S.resultShown) {
      if ($('pause').classList.contains('active')) resume(); else pause();
    }
  }
});

function pause() {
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
    input.updateAim();
    if (m instanceof LocalMatch) {
      const events = m.update(dt, input, S.feel);
      S.feel = view.handleEvents(events, m.s);
      view.update(m.s, dt, { ext: 0, aim: input.aim });
      checkEnd(m.s, 0, dt);
    } else if (m.s) {
      const events = m.update(dt, input);
      view.handleEvents(events, m.s);
      view.update(m.s, dt, { ext: m.ext, aim: input.aim });
      hud.setNet(`ping ${Math.round(m.ping)} ms`);
      checkEnd(m.s, m.localSlot, dt);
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
  const a = s.players[localSlot].wins;
  const b = s.players[1 - localSlot].wins;
  if (S.match instanceof LocalMatch) {
    const ps = S.match.info.players;
    recordTraining({
      won, nation: ps[0].nation, opponent: { name: ps[1].name, nation: ps[1].nation },
      score: [a, b], level: `Bot ${BOT_LEVELS[S.botLevel].label}`,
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
    lookTarget.set(-1.2, 1.5, 0);
  }
  const k = 1 - Math.exp(-3 * dt);
  cam.position.lerp(camTarget, k);
  look.lerp(lookTarget, k);
  cam.lookAt(look);
  if (cam.fov !== stage.baseFov) { cam.fov = stage.baseFov; cam.updateProjectionMatrix(); }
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
window.__arena = { S, stage, view, vfx, ranking, startTraining: () => { goSelect('training'); startTraining(); }, goMenu };
