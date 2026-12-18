// Ranking e histórico de partidas online.
// Com DATABASE_URL (Postgres, ex.: Neon grátis) os dados ficam salvos para sempre.
// Sem ela, usa um arquivo JSON local (bom para testar; no Render grátis esse arquivo some quando o servidor reinicia).
import { createHash } from 'node:crypto';
import { advance } from '../shared/progress.js';
export function publicId(id) {
  return createHash('sha256').update(id).digest('hex').slice(0, 24);
}
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const START_RATING = 1000;
const K = 32;
const MAX_JSON_MATCHES = 3000;

export const PID_RE = /^[A-Za-z0-9-]{8,64}$/;

/** Elo: quanto cada lado ganha/perde. */
function eloDelta(ra, rb, aWon) {
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  return Math.round(K * ((aWon ? 1 : 0) - ea));
}

const publicPlayer = (p, mePid) => ({
  key: publicId(p.id),
  stats: p.stats || {},
  name: p.name,
  rating: p.rating,
  wins: p.wins,
  losses: p.losses,
  me: !!mePid && p.id === mePid,
});

// ---------------------------------------------------------------- JSON local
class JsonStore {
  constructor(file) {
    this.file = file;
    this.data = { players: {}, matches: [], nextId: 1 };
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      /* arquivo novo */
    }
    this.saveTimer = null;
  }

  kind() {
    return 'arquivo local';
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    }, 300);
  }

  player(id, name) {
    let p = this.data.players[id];
    if (!Object.hasOwn(this.data.players, id))
      p = this.data.players[id] = { id, name, rating: START_RATING, wins: 0, losses: 0 };
    p.name = name;
    return p;
  }

  async recordMatch(m) {
    const [a, b] = m.players.map((pl) => this.player(pl.id, pl.name));
    const d0 = eloDelta(a.rating, b.rating, m.winner === 0);
    const d1 = -d0;
    a.rating += d0;
    b.rating += d1;
    if (m.winner === 0) {
      a.wins++;
      b.losses++;
    } else {
      b.wins++;
      a.losses++;
    }
    for (const [i, p] of [a, b].entries())
      p.stats = advance(p.stats, m.players[i].nation, i === m.winner, m.players[i].stats, m.forfeit);
    this.data.matches.push({
      id: this.data.nextId++,
      at: new Date().toISOString(),
      players: m.players.map((pl, i) => ({ id: pl.id, name: pl.name, nation: pl.nation, delta: i ? d1 : d0 })),
      winner: m.winner,
      score: m.score,
      duration: m.duration,
      forfeit: !!m.forfeit,
    });
    if (this.data.matches.length > MAX_JSON_MATCHES)
      this.data.matches.splice(0, this.data.matches.length - MAX_JSON_MATCHES);
    this.save();
    return [
      { rating: a.rating, delta: d0 },
      { rating: b.rating, delta: d1 },
    ];
  }

  async leaderboard(limit, mePid) {
    const all = Object.values(this.data.players)
      .filter((p) => p.wins + p.losses > 0)
      .sort((x, y) => y.rating - x.rating || y.wins - x.wins);
    const top = all.slice(0, limit).map((p, i) => ({ pos: i + 1, ...publicPlayer(p, mePid) }));
    let me = null;
    const idx = mePid ? all.findIndex((p) => p.id === mePid) : -1;
    if (idx >= 0) me = { pos: idx + 1, ...publicPlayer(all[idx], mePid) };
    return { top, me, total: all.length };
  }

  async rating(id) {
    return this.data.players[id]?.rating ?? START_RATING;
  }
  async profile(key) {
    const p = Object.values(this.data.players).find((p) => publicId(p.id) === key);
    return p ? publicPlayer(p) : null;
  }
  async balance() {
    return balance(this.data.matches.filter((m) => !m.forfeit));
  }
  async history(pid, limit) {
    const out = [];
    for (let i = this.data.matches.length - 1; i >= 0 && out.length < limit; i--) {
      const m = this.data.matches[i];
      const slot = m.players.findIndex((p) => p.id === pid);
      if (slot >= 0) out.push(shapeHistory(m, slot));
    }
    return out;
  }
}

function balance(matches) {
  const result = {};
  for (const m of matches)
    m.players.forEach(({ nation }, i) => {
      const row = (result[nation] ??= { games: 0, wins: 0 });
      row.games++;
      if (m.winner === i) row.wins++;
    });
  return result;
}
function shapeHistory(m, slot) {
  const me = m.players[slot];
  const op = m.players[1 - slot];
  return {
    at: m.at,
    won: m.winner === slot,
    nation: me.nation,
    delta: me.delta,
    opponent: { name: op.name, nation: op.nation },
    score: slot === 0 ? m.score : [m.score[1], m.score[0]],
    duration: m.duration,
    forfeit: m.forfeit,
  };
}

// ---------------------------------------------------------------- Postgres
class PgStore {
  async rating(id) {
    const result = await this.pool.query('select rating from players where id=$1', [id]);
    return result.rows[0]?.rating ?? START_RATING;
  }
  async profile(key) {
    const r = await this.pool.query(
      "select * from players where left(encode(sha256(convert_to(id,'UTF8')),'hex'),24)=$1",
      [key],
    );
    return r.rows.length ? publicPlayer(r.rows[0]) : null;
  }
  async balance() {
    const r = await this.pool.query(
      'select p0_nation,p1_nation,winner from matches where not forfeit order by id desc limit 3000',
    );
    return balance(
      r.rows.map((m) => ({ players: [{ nation: m.p0_nation }, { nation: m.p1_nation }], winner: m.winner })),
    );
  }
  constructor(pool) {
    this.pool = pool;
  }

  kind() {
    return 'Postgres';
  }

  async init() {
    await this.pool.query(`
      create table if not exists players (
        id text primary key, name text not null,
        rating int not null default ${START_RATING}, wins int not null default 0, losses int not null default 0,
        updated_at timestamptz not null default now());
      alter table players add column if not exists stats jsonb not null default '{}';
      create table if not exists matches (
        id serial primary key, at timestamptz not null default now(),
        p0_id text not null, p0_name text not null, p0_nation text not null, p0_delta int not null,
        p1_id text not null, p1_name text not null, p1_nation text not null, p1_delta int not null,
        winner int not null, score0 int not null, score1 int not null,
        duration real not null, forfeit boolean not null default false);
      create index if not exists matches_p0 on matches (p0_id, at desc);
      create index if not exists matches_p1 on matches (p1_id, at desc);
      create index if not exists players_rank on players (rating desc, wins desc);`);
  }

  async recordMatch(m) {
    const c = await this.pool.connect();
    try {
      await c.query('begin');
      const rows = [],
        progress = [];
      // As inserções também adquirem locks. Ordenar antes do primeiro UPSERT.
      for (const pl of [...m.players].sort((a, b) => a.id.localeCompare(b.id))) {
        const r = await c.query(
          `insert into players (id, name) values ($1, $2)
           on conflict (id) do update set name = excluded.name, updated_at = now()
           returning rating,stats`,
          [pl.id, pl.name],
        );
        const i = m.players.indexOf(pl);
        rows[i] = r.rows[0].rating;
        progress[i] = r.rows[0].stats;
      }
      const d0 = eloDelta(rows[0], rows[1], m.winner === 0);
      const deltas = [d0, -d0];
      const res = [];
      for (let i = 0; i < 2; i++) {
        const won = m.winner === i;
        const r = await c.query(
          `update players set rating = rating + $2, wins = wins + $3, losses = losses + $4, stats=$5, updated_at = now()
           where id = $1 returning rating`,
          [
            m.players[i].id,
            deltas[i],
            won ? 1 : 0,
            won ? 0 : 1,
            advance(progress[i], m.players[i].nation, won, m.players[i].stats, m.forfeit),
          ],
        );
        res.push({ rating: r.rows[0].rating, delta: deltas[i] });
      }
      const [p0, p1] = m.players;
      await c.query(
        `insert into matches (p0_id, p0_name, p0_nation, p0_delta, p1_id, p1_name, p1_nation, p1_delta,
           winner, score0, score1, duration, forfeit)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          p0.id,
          p0.name,
          p0.nation,
          deltas[0],
          p1.id,
          p1.name,
          p1.nation,
          deltas[1],
          m.winner,
          m.score[0],
          m.score[1],
          m.duration,
          !!m.forfeit,
        ],
      );
      await c.query('commit');
      return res;
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  async leaderboard(limit, mePid) {
    const top = await this.pool.query(
      `select id, name, rating, wins, losses, stats from players where wins + losses > 0
       order by rating desc, wins desc limit $1`,
      [limit],
    );
    const total = await this.pool.query('select count(*)::int as n from players where wins + losses > 0');
    let me = null;
    if (mePid) {
      const r = await this.pool.query(
        `select p.*, (select count(*) from players q where q.wins + q.losses > 0 and
            (q.rating > p.rating or (q.rating = p.rating and q.wins > p.wins)))::int + 1 as pos
         from players p where p.id = $1 and p.wins + p.losses > 0`,
        [mePid],
      );
      if (r.rows[0]) me = { pos: r.rows[0].pos, ...publicPlayer(r.rows[0], mePid) };
    }
    return {
      top: top.rows.map((p, i) => ({ pos: i + 1, ...publicPlayer(p, mePid) })),
      me,
      total: total.rows[0].n,
    };
  }

  async history(pid, limit) {
    const r = await this.pool.query(`select * from matches where p0_id = $1 or p1_id = $1 order by at desc limit $2`, [
      pid,
      limit,
    ]);
    return r.rows.map((row) =>
      shapeHistory(
        {
          at: row.at.toISOString(),
          players: [
            { id: row.p0_id, name: row.p0_name, nation: row.p0_nation, delta: row.p0_delta },
            { id: row.p1_id, name: row.p1_name, nation: row.p1_nation, delta: row.p1_delta },
          ],
          winner: row.winner,
          score: [row.score0, row.score1],
          duration: row.duration,
          forfeit: row.forfeit,
        },
        row.p0_id === pid ? 0 : 1,
      ),
    );
  }
}

export async function createStore() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({
      connectionString: url,
      max: 5,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
    });
    const store = new PgStore(pool);
    await store.init();
    return store;
  }
  const dir = process.env.ARENA_DATA || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data');
  return new JsonStore(path.join(dir, 'ranking.json'));
}
