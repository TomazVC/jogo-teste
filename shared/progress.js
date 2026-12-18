export function league(r) {
  return r >= 1800
    ? '🔱 Lenda'
    : r >= 1600
      ? '👑 Mestre'
      : r >= 1400
        ? '💎 Diamante'
        : r >= 1200
          ? '🥇 Ouro'
          : r >= 1000
            ? '🥈 Prata'
            : '🥉 Bronze';
}
export function level(p) {
  return 1 + Math.floor((p.wins * 3 + p.losses) / 5);
}
export function advance(old = {}, nation, won, stats = {}, forfeit = false) {
  const p = { ...old, uses: { ...old.uses }, victories: { ...old.victories } };
  p.uses[nation] = (p.uses[nation] || 0) + 1;
  if (won) p.victories[nation] = (p.victories[nation] || 0) + 1;
  for (const k of ['shots', 'hits', 'dodges']) p[k] = (p[k] || 0) + (stats[k] || 0);
  p.streak = won ? (p.streak || 0) + 1 : 0;
  p.best = Math.max(p.best || 0, p.streak);
  if (won && !forfeit) {
    if (stats.taken === 0) p.flawless = true;
    if (stats.comeback) p.comeback = true;
  }
  return p;
}
export function achievements(p) {
  return [
    ['Intocável · vença sem sofrer dano', p.flawless],
    ['Senhor das marés · 10 vitórias com Água', p.victories?.mare >= 10],
    ['Virada · vença após ficar atrás com menos de 10% de vida', p.comeback],
  ];
}
