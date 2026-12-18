// Tela de Ranking (online, salvo no servidor) e histórico de partidas (online + treino local).
import { NATIONS } from '../../shared/nations.js';

const TRAIN_KEY = 'arena.trainHistory';
const MAX_TRAIN = 20;

import {league,level} from '../../shared/progress.js';
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Id anônimo e permanente deste navegador (é ele que liga você às suas partidas no ranking). */
export function playerId() {
  try {
    let id = localStorage.getItem('arena.pid');
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('arena.pid', id);
    }
    return id;
  } catch {
    return null;
  }
}

export function recordTraining(entry) {
  try {
    const list = JSON.parse(localStorage.getItem(TRAIN_KEY) || '[]');
    list.unshift({ at: new Date().toISOString(), ...entry });
    localStorage.setItem(TRAIN_KEY, JSON.stringify(list.slice(0, MAX_TRAIN)));
  } catch { /* sem armazenamento */ }
}

function trainingHistory() {
  try { return JSON.parse(localStorage.getItem(TRAIN_KEY) || '[]'); } catch { return []; }
}

function nationTag(id) {
  const n = NATIONS[id];
  if (!n) return '';
  return `<span class="n-tag" style="--c:${n.color}" title="${esc(n.name)}">${esc(n.element)}</span>`;
}

function when(iso) {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'agora';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 7) return `há ${Math.floor(diff / 86400)} d`;
  return d.toLocaleDateString('pt-BR');
}

function winRate(p) {
  const g = p.wins + p.losses;
  return g ? Math.round((p.wins / g) * 100) : 0;
}

function rankRow(p) {
  const medal = p.pos <= 3 ? ` medal m${p.pos}` : '';
  return `<li class="rank-row${p.me ? ' me' : ''}">
    <span class="pos${medal}">${p.pos}</span>
    <span class="who"><a href="?perfil=${p.key}">${esc(p.name)}</a> <small>${league(p.rating)} · Nv. ${level(p)}</small>${p.me ? ' <em>(você)</em>' : ''}</span>
    <span class="pts">${p.rating}</span>
    <span class="wl"><b class="w">${p.wins}V</b> <b class="l">${p.losses}D</b></span>
    <span class="pct">${winRate(p)}%</span>
  </li>`;
}

function historyRow(m, kind) {
  const delta = kind === 'online' && typeof m.delta === 'number'
    ? `<span class="delta ${m.delta >= 0 ? 'up' : 'down'}">${m.delta >= 0 ? '+' : ''}${m.delta}</span>`
    : `<span class="delta muted">${kind === 'treino' ? esc(m.level || 'treino') : ''}</span>`;
  return `<li class="hist-row ${m.won ? 'won' : 'lost'}">
    <span class="res">${m.won ? 'V' : 'D'}</span>
    <span class="vs">${nationTag(m.nation)} <i>vs</i> ${esc(m.opponent.name)} ${nationTag(m.opponent.nation)}</span>
    <span class="score">${m.score[0]}–${m.score[1]}${m.forfeit ? ' <em>W.O.</em>' : ''}</span>
    ${delta}
    <span class="when">${when(m.at)}</span>
  </li>`;
}

export class RankingScreen {
  constructor(root) {
    this.root = root;
    this.tab = 'top';
    root.querySelectorAll('[data-rtab]').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.rtab)));
  }

  open() {
    this.root.classList.add('active');
    this.show(this.tab);
  }

  close() { this.root.classList.remove('active'); }

  async show(tab) {
    this.tab = tab;
    this.root.querySelectorAll('[data-rtab]').forEach((b) => b.classList.toggle('on', b.dataset.rtab === tab));
    const body = this.root.querySelector('.rank-body');
    body.innerHTML = '<p class="hint center">Carregando…</p>';
    const pid = playerId();
    try {
      if (tab === 'top') {
        const r = await fetch(`/api/ranking${pid ? `?pid=${encodeURIComponent(pid)}` : ''}`);
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        if (this.tab !== 'top') return;
        if (!d.top.length) {
          body.innerHTML = '<p class="hint center">Ninguém no ranking ainda. Vença uma partida online e seja o primeiro!</p>';
          return;
        }
        const meOutside = d.me && !d.top.some((p) => p.me);
        body.innerHTML = `
          <div class="rank-head"><span>#</span><span>Jogador</span><span>Pontos</span><span>V / D</span><span>%</span></div>
          <ol class="rank-list">${d.top.map(rankRow).join('')}</ol>
          ${meOutside ? `<ol class="rank-list mine">${rankRow(d.me)}</ol>` : ''}
          <p class="hint">Bronze até 999 · Prata 1.000 · Ouro 1.200 · Diamante 1.400 · Mestre 1.600 · Lenda 1.800. Cada 5 XP vale um nível. Vitória dá 3 XP e derrota dá 1 XP.</p>`;
      } else {
        const online = pid ? await fetch(`/api/history?pid=${encodeURIComponent(pid)}`).then((r) => (r.ok ? r.json() : { matches: [] })) : { matches: [] };
        if (this.tab !== 'hist') return;
        const train = trainingHistory();
        body.innerHTML = `
          <h3>Online</h3>
          ${online.matches.length ? `<ol class="hist-list">${online.matches.map((m) => historyRow(m, 'online')).join('')}</ol>`
            : '<p class="hint">Nenhuma partida online ainda.</p>'}
          <h3>Treino</h3>
          ${train.length ? `<ol class="hist-list">${train.map((m) => historyRow(m, 'treino')).join('')}</ol>`
            : '<p class="hint">Nenhum treino ainda.</p>'}`;
      }
    } catch {
      body.innerHTML = '<p class="hint err center">Não consegui falar com o servidor agora. Tente de novo em instantes.</p>';
    }
  }
}
