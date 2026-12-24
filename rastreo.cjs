// Rebotes y asistencias potenciales por juego, del rastreo oficial de la NBA que SportsDataverse publica en GitHub (CC BY 4.0).
// Rebotes: vienen por juego. Asistencias: la NBA solo da el acumulado, así que el juego sale de restar dos cortes seguidos;
// si entre cortes jugó más de una vez no se puede separar y queda null. Es contexto: no entra en la probabilidad.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const BASE = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-raw/main/nba_stats/json/', F = path.join(__dirname, 'historial', 'rastreo.json');
const EQ = { NYK: 'NY', GSW: 'GS', SAS: 'SA', NOP: 'NO', UTA: 'UTAH', WAS: 'WSH' }; // siglas de la NBA a las de ESPN
const norma = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/-/g, ' ').split(/\s+/).filter((x) => x && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(x)).sort().join(' ');
const nuevo = (temporada) => ({ temporada, hecho: [], tot: {}, d: {} });
const filas = (x) => { const r = x.resultSets[0]; return r.rowSet.map((f) => Object.fromEntries(r.headers.map((h, i) => [h, f[i]]))); };

// Registro de juegos: {pid: [{gid, llave, n, ast}]} del más viejo al más nuevo
function porJugador(log) {
  const P = {};
  for (const r of filas(log)) (P[r.PLAYER_ID] ??= []).push({ gid: r.GAME_ID, f: r.GAME_DATE.slice(0, 10), llave: `${r.GAME_DATE.slice(0, 10)}|${EQ[r.TEAM_ABBREVIATION] || r.TEAM_ABBREVIATION}`, n: norma(r.PLAYER_NAME), ast: r.AST, reb: r.REB });
  for (const k in P) P[k].sort((a, b) => a.f.localeCompare(b.f) || a.gid.localeCompare(b.gid));
  return P;
}
const celda = (E, g) => ((E.d[g.llave] ??= {})[g.n] ??= [null, null]);

function sumaJuego(E, caja, P) {
  const b = caja.boxScorePlayerTrack; if (!b || E.hecho.includes(b.gameId)) return 0;
  let n = 0;
  for (const j of [...b.homeTeam.players, ...b.awayTeam.players]) {
    const g = (P[j.personId] || []).find((x) => x.gid === b.gameId), r = j.statistics?.reboundChancesTotal;
    if (!g || !Number.isFinite(r) || r < g.reb) continue; // no jugó, o el dato no cuadra con sus rebotes
    celda(E, g)[0] = r; n++;
  }
  if (n >= 10) E.hecho.push(b.gameId); // si aún no está completo se vuelve a intentar
  return n;
}

function sumaPases(E, totales, P) {
  let n = 0;
  for (const r of filas(totales)) {
    const [gp, pot] = E.tot[r.PLAYER_ID] || [0, 0], g = (P[r.PLAYER_ID] || [])[r.GP - 1], d = r.POTENTIAL_AST - pot;
    if (r.GP === gp + 1 && g && d >= g.ast && d <= 45) { celda(E, g)[1] = d; n++; }
    E.tot[r.PLAYER_ID] = [r.GP, r.POTENTIAL_AST];
  }
  return n;
}

async function actualizar(temporada) {
  let E; try { E = JSON.parse(fs.readFileSync(F, 'utf8')); } catch { /* primera vez */ }
  if (E?.temporada !== temporada) E = nuevo(temporada);
  try {
    const baja = async (r) => { const x = await fetch(BASE + r, { signal: AbortSignal.timeout(30000) }); return x.ok ? x.json() : null; };
    const [log, pases] = await Promise.all([baja(`leaguegamelog/${temporada}/regular-season_p.json`), baja(`leaguedashptstats/${temporada}/regular-season_passing_totals.json`)]);
    if (!log) throw new Error('sin registro de juegos');
    const P = porJugador(log), falta = [...new Set(Object.values(P).flat().map((g) => g.gid))].filter((g) => !E.hecho.includes(g)).sort().slice(-40);
    let j = 0; for (const g of falta) { const c = await baja(`boxscoreplayertrackv3/${temporada}/${g}.json`); if (c && sumaJuego(E, c, P)) j++; }
    const a = pases ? sumaPases(E, pases, P) : 0;
    if (j || a) fs.writeFileSync(F, JSON.stringify(E));
    console.log(`Potenciales: ${j} juegos y ${a} asistencias nuevas; ${E.hecho.length} juegos en total`);
  } catch (e) { console.log('Potenciales: sin actualizar,', e.message); }
  return E;
}
// Valores de un jugador en una fecha; null si no hay dato
const de = (E, fecha, eq, nombre) => E?.d?.[`${fecha}|${eq}`]?.[norma(nombre)] || [null, null];
module.exports = { actualizar, porJugador, sumaJuego, sumaPases, nuevo, de, norma, F };
