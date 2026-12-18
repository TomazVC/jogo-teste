import { esc, playerId } from './ranking.js';
import { league, level, achievements, advance } from '../../shared/progress.js';
import { ARENAS, NATIONS, NATION_IDS } from '../../shared/nations.js';

const $ = (id) => document.getElementById(id);
const read = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? f;
  } catch {
    return f;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
export const career = read('arena.career', { wins: 0, losses: 0, bestWave: 0 });
const friends = read('arena.friends', []);
export function finish(p, won, wave, toast) {
  const before = achievements(career);
  Object.assign(career, advance(career, p.nation, won, p.stats));
  career[won ? 'wins' : 'losses']++;
  if (wave && won) career.bestWave = Math.max(career.bestWave, wave);
  const rewards = achievements(career)
    .filter(([, yes], i) => yes && !before[i][1])
    .map(([name]) => name.split(' · ')[0]);
  if (won && [1, 3, 5].includes(career.wins)) rewards.push('Novo visual');
  if (rewards.length) toast(rewards.join(' • '));
  write('arena.career', career);
}
function stats(p) {
  const fav = Object.keys(p.uses || {}).sort((a, b) => p.uses[b] - p.uses[a])[0];
  return `<p>Favorita · ${NATIONS[fav]?.name || '—'}<br>Acerto · ${p.shots ? Math.round((100 * p.hits) / p.shots) : 0}% de ${p.shots || 0} ataques<br>Esquivas perfeitas · ${p.dodges || 0}<br>Maior sequência · ${p.best || 0} vitórias</p>
 <h3>Conquistas</h3>${achievements(p)
   .map(([name, ok]) => '<small>' + (ok ? '🏅' : '◇') + ' ' + name + '</small>')
   .join('')}`;
}
async function get(path) {
  const r = await fetch('/api/' + path);
  if (!r.ok) throw Error();
  return r.json();
}
export function community({ start, select, state }) {
  const sheet = $('sheet'),
    box = $('contents');
  const open = (title) => {
    box.innerHTML = '<h2>' + title + '</h2>';
    sheet.showModal();
  };
  const append = (html) => box.insertAdjacentHTML('beforeend', html);
  $('close-sheet').onclick = () => sheet.close();
  function friendButton(p) {
    if (!p.key) return '';
    const saved = friends.some((f) => f.key === p.key);
    return `<div class="row"><b>${esc(p.name)}</b><button class="btn small" data-save="${p.key}" data-name="${esc(p.name)}">${saved ? 'Remover' : '+ Amigo'}</button>${saved ? '<button class="btn small" data-invite="' + p.key + '">Convidar de novo</button>' : ''}</div>`;
  }
  async function profile(key) {
    open(key ? 'Perfil público' : 'Meu perfil');
    if (!key) {
      append(`<h3>Neste navegador · ${career.wins}V / ${career.losses}D</h3>
   <small>Treino, ondas e partidas online concluídas · Recorde de ${career.bestWave} ondas</small>${stats(career)}
   <h3>Amigos</h3>${friends.map(friendButton).join('') || '<small>Abra um perfil pelo ranking ou salve o adversário após o duelo.</small>'}
   <h3>Competitivo online</h3>`);
    }
    try {
      const p = key ? await get('profile/' + key) : (await get('ranking?pid=' + playerId())).me;
      if (!p) {
        append('<small>Conclua um duelo online para publicar seu perfil.</small>');
        return;
      }
      append(
        `<p>${esc(p.name)} · ${league(p.rating)} · Nv. ${level(p)}<br>${p.rating} pontos · ${p.wins}V / ${p.losses}D</p>`,
      );
      if (key) append(stats(p.stats) + friendButton(p));
      const link = location.origin + location.pathname + '?perfil=' + p.key;
      append(
        '<input aria-label="Link público" readonly value="' +
          esc(link) +
          '"><button class="btn" id="share">Copiar perfil público</button>',
      );
      $('share').onclick = async (e) => {
        try {
          await navigator.clipboard.writeText(link);
          e.target.textContent = 'Copiado!';
        } catch {
          box.querySelector('input').select();
        }
      };
    } catch {
      append('<small>Perfil online indisponível.</small>');
    }
  }
  async function rooms() {
    open('Salas públicas');
    append('<button class="btn small" id="refresh">Atualizar</button>');
    $('refresh').onclick = rooms;
    try {
      const list = await get('rooms?pid=' + playerId());
      if (!list.length) append('<p>Nenhuma sala aberta. Inicie uma partida rápida para abrir a primeira.</p>');
      for (const r of list) {
        const watch = r.names.length === 2;
        append(
          `<div class="row"><b>${r.names.map(esc).join(' × ')}<small>${ARENAS[r.arena]} · ${r.elo} pts · ${r.watchers} assistindo · ${r.queue} na fila</small></b><button class="btn small" data-room="${esc(r.id)}" data-mode="${watch ? 'watch' : 'seat'}">${watch ? 'Assistir' : 'Entrar'}</button></div>`,
        );
      }
    } catch {
      append('<p>Servidor indisponível.</p>');
    }
  }
  async function balance() {
    open('Vitórias por nação');
    append('<small>Até 3.000 duelos online recentes, sem abandonos. Cada escolha conta uma participação.</small>');
    try {
      const d = await get('balance');
      for (const id of NATION_IDS) {
        const { wins = 0, games = 0 } = d[id] || {};
        append(
          `<div class="row"><b>${NATIONS[id].name}</b>${wins} / ${games} · ${games ? Math.round((100 * wins) / games) + '%' : '—'}</div>`,
        );
      }
    } catch {
      append('<p>Dados indisponíveis.</p>');
    }
  }
  box.onclick = (e) => {
    const d = e.target.dataset;
    if (d.save) {
      const i = friends.findIndex((f) => f.key === d.save);
      if (i >= 0) friends.splice(i, 1);
      else friends.push({ key: d.save, name: d.name });
      write('arena.friends', friends);
      profile();
    }
    if (d.invite) {
      sheet.close();
      select('online');
      start('create', d.invite);
    }
    if (d.room) {
      sheet.close();
      $('room-code').value = d.room;
      start(d.mode);
    }
  };
  async function invites() {
    if (state.screen !== 'menu' || !playerId()) return;
    try {
      const m = await get('invites?pid=' + playerId());
      $('invite').hidden = !m;
      if (m) {
        $('invite').textContent = m.name + ' convidou você';
        $('invite').onclick = () => {
          select('online');
          $('room-code').value = m.code;
        };
      }
    } catch {}
  }
  setInterval(invites, 7000);
  invites();
  const key = new URLSearchParams(location.search).get('perfil');
  if (/^[a-f0-9]{24}$/.test(key)) profile(key);
  return {
    rooms,
    profile,
    balance,
    opponent(p) {
      open('Adversário');
      append(friendButton(p));
    },
  };
}
