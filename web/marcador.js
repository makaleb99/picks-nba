// Resultado de un partido terminado según ESPN, sin clave. Sirve para calificar la misma noche, como provisional,
// hasta que llegan los datos oficiales de la mañana. Lo usan el generador (require) y la app (window.Marcador).
(function (raiz) {
'use strict';
const URL_ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=';
const PAR = { fga: ['fieldGoals', 1], fgm: ['fieldGoals', 0], tpa: ['threePointFieldGoals', 1], tpm: ['threePointFieldGoals', 0], fta: ['freeThrows', 1], ftm: ['freeThrows', 0] };
const SOLO = { pts: 'points', reb: 'rebounds', ast: 'assists', stl: 'steals', blk: 'blocks', tov: 'turnovers', min: 'minutes' };
const suma = (q) => [q[0], q[0] + q[1], q.reduce((a, b) => a + b, 0)];
// Mismo formato que cajas.json: [local, visita, {jugador: [campos]}] con acumulados a 1C, 1T y final. null si no ha terminado o viene incompleto
function leer(j, campos) {
  const c = j?.header?.competitions?.[0]; if (!c?.status?.type?.completed) return null;
  const q = (lado) => (c.competitors.find((x) => x.homeAway === lado)?.linescores || []).map((x) => parseFloat(x.displayValue ?? x.value));
  const h = q('home'), v = q('away'); if (h.length < 4 || v.length < 4 || [...h, ...v].some((x) => !Number.isFinite(x))) return null;
  const J = {}; let equipos = 0;
  for (const t of j.boxscore?.players || []) {
    const s = t.statistics?.[0]; if (!s?.keys) continue; let n = 0;
    const dato = (st, k) => { const p = PAR[k], i = s.keys.findIndex((x) => (p ? x.startsWith(p[0] + 'Made-') : x === SOLO[k])); return i < 0 ? NaN : parseFloat(p ? st[i]?.split('-')[p[1]] : st[i]); };
    for (const a of s.athletes || []) if (a.stats?.length && dato(a.stats, 'min') > 0) { const f = campos.map((k) => dato(a.stats, k)); if (f.some((x) => !Number.isFinite(x))) return null; J[a.athlete.id] = f; n++; }
    if (n >= 5) equipos++;
  }
  return equipos === 2 ? [suma(h), suma(v), J] : null;
}
async function descargar(id, campos) {
  try { const r = await fetch(URL_ESPN + encodeURIComponent(id), { signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; if (typeof window === 'undefined' && !descargar.dicho) { descargar.dicho = 1; console.log('Marcadores de ESPN desde la app:', r.headers.get('access-control-allow-origin') || 'no lo indica'); } return leer(await r.json(), campos); } catch { return null; }
}
// Valor real de un pick: número, 'fuera' si el jugador no jugó, o null
const SUM = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'], sb: ['stl', 'blk'] };
function valor(c, g, campos) {
  if (c.k[0] === 'j') { const b = g[2][c.k.split('-')[1]]; if (!b) return 'fuera'; const w = (n) => b[campos.indexOf(n)]; return SUM[c.m] ? SUM[c.m].reduce((a, n) => a + w(n), 0) : c.m === 't2a' ? w('fga') - w('tpa') : c.m === 't2m' ? w('fgm') - w('tpm') : w(c.m); }
  const n = ['c1', 't1', 'final'].indexOf(c.et), a = g[c.casa ? 0 : 1][n], b = g[c.casa ? 1 : 0][n];
  return c.m === 'total' ? a + b : c.m === 'eq' ? a : a - b;
}
const E = { leer, descargar, valor };
if (typeof module !== 'undefined') module.exports = E; else raiz.Marcador = E;
})(typeof window !== 'undefined' ? window : globalThis);
