// Descarga datos, proyecta los próximos partidos y escribe web/feed.json. Uso: node generar-feed.cjs
// Lee cuotas.json, que escribe cuotas-oddspapi.cjs. Campos: jugador o equipo, mercado, etapa, linea, over, under (Bet365),
// justo (probabilidad de "over" en el mercado, sin margen), casas, firme, otras {casa: [over, under]}, hora.
// Mercados de equipo: 'gana' (linea 0), 'hcp', 'total', 'eq'. En 'gana' y 'hcp', over = gana o cubre.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const M = require('./motor-nba.cjs'), S = require('./simulador-partido.cjs'), R = require('./resultados.cjs');
const BASE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/';
const LOCAL = process.env.DATOS_DIR; // carpeta con los CSV ya descargados, para pruebas
const AHORA = process.env.AHORA ? new Date(process.env.AHORA) : new Date();
const norma = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/-/g, ' ').split(/\s+/).filter((x) => x && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(x)).sort().join(' ');
const MARGEN_UN_LADO = 1.06; // margen supuesto cuando solo se conoce un lado de la cuota
const TITULARES_MIN = 18;
const CAMPOS = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm'];

function leerCsv(t) {
  const filas = []; let f = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
    else if (x === '"') q = true;
    else if (x === ',') { f.push(c); c = ''; }
    else if (x === '\n') { f.push(c.replace(/\r$/, '')); filas.push(f); f = []; c = ''; }
    else c += x;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  const h = filas.shift();
  return filas.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
async function bajar(carpeta, archivo) {
  if (LOCAL) return leerCsv(fs.readFileSync(path.join(LOCAL, archivo), 'utf8'));
  let error;
  for (let i = 0; i < 5; i++) { // el servidor a veces falla unos segundos
    if (i) await new Promise((ok) => setTimeout(ok, 5000 * 2 ** (i - 1)));
    try { const r = await fetch(BASE + carpeta + '/' + archivo); if (r.ok) return leerCsv(await r.text()); error = r.status; } catch (e) { error = e.message; }
  }
  throw new Error(`No se pudo descargar ${archivo} tras 5 intentos: ${error}`);
}
const diaCR = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
const semilla = (s) => [...s].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
const red = (x, d = 3) => +x.toFixed(d);
const VALOR = {
  pts: (j) => j.pts, reb: (j) => j.reb, ast: (j) => j.ast, stl: (j) => j.stl, blk: (j) => j.blk, tov: (j) => j.tov,
  fga: (j) => j.fga, fgm: (j) => j.fgm, t2a: (j) => j.fga - j.tpa, t2m: (j) => j.fgm - j.tpm, tpa: (j) => j.tpa, tpm: (j) => j.tpm,
  fta: (j) => j.fta, ftm: (j) => j.ftm, pra: (j) => j.pts + j.reb + j.ast, pr: (j) => j.pts + j.reb, pa: (j) => j.pts + j.ast,
  ra: (j) => j.reb + j.ast, sb: (j) => j.stl + j.blk,
};

async function main() {
  const temporada = +diaCR(AHORA).slice(0, 4) + (+diaCR(AHORA).slice(5, 7) >= 9 ? 1 : 0), anios = [temporada - 1, temporada];
  const jug = [], eq = [];
  for (const y of anios) {
    jug.push(...await bajar('espn_nba_player_boxscores', `player_box_${y}.csv`));
    eq.push(...await bajar('espn_nba_team_boxscores', `team_box_${y}.csv`));
  }
  const cal = await bajar('espn_nba_schedules', `nba_schedule_${temporada}.csv`);
  if (process.env.HASTA) { // reconstruir un día pasado sin ver el futuro
    for (const a of [jug, eq]) a.splice(0, a.length, ...a.filter((r) => r.game_date <= process.env.HASTA));
    for (const x of cal) if (diaCR(x.date) > process.env.HASTA) { x.status_type_completed = 'false'; x.home_linescores = x.away_linescores = ''; }
  }
  const calAnt = await bajar('espn_nba_schedules', `nba_schedule_${temporada - 1}.csv`);
  const sirve = (r) => ['2', '3'].includes(String(parseInt(r.season_type, 10))) && !['STARS', 'STRIPES', 'WORLD'].includes(r.team_abbreviation);

  // Historial de jugadores
  const hist = new Map(), L = {}, sum = (k, v) => { L[k] = (L[k] || 0) + v; };
  for (const r of jug.filter((x) => sirve(x) && +x.minutes > 0).sort((a, b) => a.game_date.localeCompare(b.game_date))) {
    const j = { fecha: r.game_date, eq: r.team_abbreviation, rival: r.opponent_team_abbreviation, casa: r.home_away === 'home',
      min: +r.minutes, fga: +r.field_goals_attempted, fgm: +r.field_goals_made, tpa: +r.three_point_field_goals_attempted, tpm: +r.three_point_field_goals_made,
      fta: +r.free_throws_attempted, ftm: +r.free_throws_made, reb: +r.rebounds, ast: +r.assists, stl: +r.steals, blk: +r.blocks, tov: +r.turnovers, pts: +r.points };
    if (!hist.has(r.athlete_id)) hist.set(r.athlete_id, { nombre: r.athlete_display_name, juegos: [] });
    hist.get(r.athlete_id).juegos.unshift(j);
    sum('min', j.min); sum('a2', j.fga - j.tpa); sum('m2', j.fgm - j.tpm); sum('a3', j.tpa); sum('m3', j.tpm);
    for (const k of ['fta', 'ftm', 'reb', 'ast', 'stl', 'blk', 'tov']) sum(k, j[k]);
  }
  const liga = { p2: L.m2 / L.a2, p3: L.m3 / L.a3, ftp: L.ftm / L.fta };
  for (const k of ['a2', 'a3', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov']) liga[k] = L[k] / L.min;

  // Historial de equipos
  const g = new Map(), fechasEq = {}, abrev = {};
  for (const r of eq.filter(sirve).sort((a, b) => a.game_date.localeCompare(b.game_date))) {
    const caja = { fga: +r.field_goals_attempted, fgm: +r.field_goals_made, tpa: +r.three_point_field_goals_attempted, tpm: +r.three_point_field_goals_made,
      fta: +r.free_throws_attempted, ftm: +r.free_throws_made, oreb: +r.offensive_rebounds, tov: +r.total_turnovers };
    abrev[norma(r.team_display_name)] = r.team_abbreviation;
    (fechasEq[r.team_abbreviation] ??= []).unshift(r.game_date);
    if (!(caja.fga > 40)) continue;
    if (!g.has(r.game_id)) g.set(r.game_id, { fecha: r.game_date });
    g.get(r.game_id)[r.team_home_away === 'home' ? 'local' : 'visita'] = { id: r.team_abbreviation, caja };
  }
  const previos = [...g.values()].filter((x) => x.local && x.visita);
  const lg = S.promedioLiga(previos.slice(-1300)), PE = S.perfilesEquipos(previos, lg);

  // Próxima jornada con partidos pendientes
  const pend = cal.filter((x) => x.status_type_completed.toLowerCase() !== 'true' && new Date(x.date) > AHORA && PE[x.home_abbreviation] && PE[x.away_abbreviation]);
  pend.sort((a, b) => new Date(a.date) - new Date(b.date));
  const dia = pend.length ? diaCR(pend[0].date) : null, hoy = pend.filter((x) => diaCR(x.date) === dia);
  const tabla = (a) => { const t = {}, n = a.length; for (let x = -45.5; x < 290; x++) { let c = 0; for (const v of a) if (v > x) c++; const p = c / n; if (p < 0.06) break; if (p < 0.94) t[x] = red(p); } return t; };
  const partidos = hoy.map((x) => {
    const sim = S.simularEnfrentamiento(PE[x.home_abbreviation], PE[x.away_abbreviation], lg, { simulaciones: 5000, semilla: semilla(x.game_id) }), f = S.resumen(sim).etapas, alt = {};
    for (const e of ['c1', 't1', 'final']) alt[e] = { hcpL: tabla(sim[e].margen), hcpV: tabla(sim[e].margen.map((m) => -m)), total: tabla(sim[e].total), eqL: tabla(sim[e].local), eqV: tabla(sim[e].visita) };
    return { id: x.game_id, hora: new Date(x.date).toISOString(), local: x.home_abbreviation, visita: x.away_abbreviation, pl: Math.round(f.final.local), pv: Math.round(f.final.visita), ganaLocal: red(f.final.ganaLocal), alt };
  });

  // Partidos jugados por equipo, con acumulado a 1C, 1T y final
  const equipos = {}, val = (x) => [...String(x).matchAll(/'value': ([\d.]+)/g)].map((m) => +m[1]);
  for (const x of [...cal, ...calAnt].filter((y) => y.status_type_completed.toLowerCase() === 'true' && [2, 3].includes(parseInt(y.season_type, 10))).sort((a, b) => new Date(b.date) - new Date(a.date))) {
    const h = val(x.home_linescores), v = val(x.away_linescores); if (h.length < 4 || v.length < 4) continue;
    const ac = (q) => [q[0], q[0] + q[1], q.reduce((a, b) => a + b, 0)], f = diaCR(x.date);
    (equipos[x.home_abbreviation] ??= []).push([f, x.away_abbreviation, 1, ac(h), ac(v)]);
    (equipos[x.away_abbreviation] ??= []).push([f, x.home_abbreviation, 0, ac(v), ac(h)]);
  }
  // Lo que cada equipo permite por partido (contexto; no entra en la probabilidad)
  const perm = {}, inicio = `${temporada - 1}-09-01`;
  for (const h of hist.values()) for (const j of h.juegos) if (j.fecha >= inicio) { const o = (perm[j.rival] ??= { d: new Set() }); o.d.add(j.fecha); for (const k in VALOR) o[k] = (o[k] || 0) + VALOR[k](j); }
  const permite = {}, rivalDe = Object.fromEntries(partidos.flatMap((p) => [[p.local, p.visita], [p.visita, p.local]]));
  for (const k in VALOR) Object.entries(perm).map(([e, o]) => [e, o[k] / o.d.size]).sort((a, b) => b[1] - a[1]).forEach(([e, x], i) => { (permite[e] ??= {})[k] = [red(x, 1), i + 1]; });

  let cuotas = []; try { cuotas = JSON.parse(fs.readFileSync(path.join(__dirname, 'cuotas.json'), 'utf8')); } catch { /* sin cuotas todavía */ }
  const props = [], jugadores = {}, w = M.CONFIG.pesoModelo, cq = {}, porJug = {}, vistos = new Set();
  // [línea, over, under, justo, casas, firme, otras]
  const fila = (c) => [c.linea, c.over, c.under, c.justo, c.casas, c.firme ? 1 : 0, c.otras];
  for (const c of cuotas) {
    if (!partidos.some((x) => Math.abs(new Date(x.hora) - c.ini) < 3 * 36e5)) continue; // cuota de otra jornada
    if (c.jugador) { (porJug[norma(c.jugador)] ??= []).push(c); continue; }
    const e = abrev[norma(c.equipo)] || c.equipo, p = partidos.find((x) => x.local === e || x.visita === e);
    if (p && Math.abs(new Date(p.hora) - c.ini) < 3 * 36e5) (cq[`e-${p.id}-${e}-${c.mercado}-${c.etapa}`] ??= []).push(fila(c));
  }
  for (const [id, h] of hist) {
    const u = h.juegos[0], p = partidos.find((x) => x.local === u.eq || x.visita === u.eq);
    if (!p || !fechasEq[u.eq].slice(0, 2).includes(u.fecha)) continue; // no jugó en los últimos 2 del equipo
    const pf = M.perfilJugador(h.juegos.slice(0, 82), liga); if (!pf || pf.min < TITULARES_MIN) continue;
    const casa = p.local === u.eq, rival = casa ? p.visita : p.local;
    const sim = M.simularJugador(pf, {}, semilla(id + p.id));
    const ver = h.juegos.filter((g, n) => n < 20 || g.fecha >= inicio || g.rival === rival);
    jugadores[id] = { n: h.nombre, eq: u.eq, rival, casa, partido: p.id, min: red(pf.min, 1), j: ver.map((g) => [g.fecha, g.rival, g.casa ? 1 : 0, Math.round(g.min), ...CAMPOS.map((c) => g[c])]) };
    for (const [k, v] of Object.entries(VALOR)) {
      const u10 = h.juegos.slice(0, 10).map(v), alt = {}, linea = Math.floor(u10.reduce((a, b) => a + b, 0) / u10.length) + 0.5, ref = M.probabilidades(sim[k], linea).over;
      for (let x = 0.5; x < 80; x++) { const o = M.calibrar(M.probabilidades(sim[k], x).over, k, ref); if (o < 0.06) break; if (o < 0.94) alt[x] = red(o); }
      const cs = (porJug[norma(h.nombre)] || []).filter((c) => c.mercado === k && Math.abs(new Date(p.hora) - c.ini) < 3 * 36e5); if (cs.length) { cq[`j-${id}-${k}`] = cs.map(fila); vistos.add(norma(h.nombre)); }
      props.push({ id, m: k, linea, alt });
    }
  }
  const hasta = previos.at(-1).fecha;
  const out = { generado: AHORA.toISOString(), datosHasta: hasta, dia, pesoModelo: w, margenUnLado: MARGEN_UN_LADO, inicio, campos: CAMPOS, partidos, equipos: Object.fromEntries(Object.entries(equipos).filter(([e]) => rivalDe[e]).map(([e, a]) => [e, a.filter((g, i) => i < 20 || g[0] >= inicio || g[1] === rivalDe[e])])), permite, jugadores, props, cq, horaCuotas: cuotas.filter((c) => partidos.some((x) => Math.abs(new Date(x.hora) - c.ini) < 3 * 36e5)).reduce((a, c) => (c.hora > a ? c.hora : a), '') || null };
  if (partidos.length && !props.length) throw new Error('Hay partidos pero ninguna proyección: no se publica');
  fs.mkdirSync(path.join(__dirname, 'web'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'web', 'feed.json'), JSON.stringify(out));
  // Datos de los últimos 40 días para que cada persona califique sus propios picks en su teléfono
  const desde = new Date(+AHORA - 40 * 864e5).toISOString().slice(0, 10), G = {};
  for (const x of cal) if (x.status_type_completed.toLowerCase() === 'true' && diaCR(x.date) >= desde) {
    const h = val(x.home_linescores), v = val(x.away_linescores); if (h.length < 4 || v.length < 4) continue;
    const ac = (q) => [q[0], q[0] + q[1], q.reduce((a, b) => a + b, 0)]; G[x.game_id] = [ac(h), ac(v), {}];
  }
  const COL = { pts: 'points', reb: 'rebounds', ast: 'assists', stl: 'steals', blk: 'blocks', tov: 'turnovers', fga: 'field_goals_attempted', fgm: 'field_goals_made', tpa: 'three_point_field_goals_attempted', tpm: 'three_point_field_goals_made', fta: 'free_throws_attempted', ftm: 'free_throws_made' };
  for (const r of jug) if (G[r.game_id] && +r.minutes > 0) G[r.game_id][2][r.athlete_id] = CAMPOS.map((c) => +r[COL[c]]);
  for (const id in G) if (!Object.keys(G[id][2]).length) delete G[id]; // aún sin datos de jugadores
  fs.writeFileSync(path.join(__dirname, 'web', 'cajas.json'), JSON.stringify({ campos: CAMPOS, g: G }));

  // Registro de picks y resultados. Si falla, la app se publica igual
  try {
    const HF = path.join(__dirname, 'historial', 'picks.json'); let H = []; try { H = JSON.parse(fs.readFileSync(HF, 'utf8')); } catch { /* primera vez */ }
    H = R.registrar(H, out, +AHORA);
    const pj = new Set(H.filter((c) => !c.res || c.prov).map((c) => c.partido)), cajas = {}, marc = {};
    for (const r of jug) if (pj.has(r.game_id)) (cajas[r.game_id] ??= {})[r.athlete_id] = +r.minutes > 0 ? { fga: +r.field_goals_attempted, fgm: +r.field_goals_made, tpa: +r.three_point_field_goals_attempted, tpm: +r.three_point_field_goals_made, fta: +r.free_throws_attempted, ftm: +r.free_throws_made, reb: +r.rebounds, ast: +r.assists, stl: +r.steals, blk: +r.blocks, tov: +r.turnovers, pts: +r.points } : null;
    for (const x of cal) if (pj.has(x.game_id) && x.status_type_completed.toLowerCase() === 'true') marc[x.game_id] = [val(x.home_linescores), val(x.away_linescores)];
    R.calificar(H, (c) => {
      const mk = marc[c.partido]; if (!mk) return null;
      if (c.k[0] === 'j') { const b = cajas[c.partido]; if (!b) return null; const j = b[c.k.split('-')[1]]; return j ? VALOR[c.m](j) : 'fuera'; }
      const n = { c1: 1, t1: 2, final: 99 }[c.et], t = (q) => q.slice(0, n).reduce((a, b) => a + b, 0); if (mk[0].length < 4) return null;
      return c.casa ? t(mk[0]) - t(mk[1]) : t(mk[1]) - t(mk[0]);
    }, +AHORA);
    H.sort((a, b) => a.ini.localeCompare(b.ini) || b.ev - a.ev);
    fs.mkdirSync(path.dirname(HF), { recursive: true }); fs.writeFileSync(HF, '[\n' + H.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n');
    fs.writeFileSync(path.join(__dirname, 'web', 'resultados.json'), JSON.stringify(H));
    const n = (x) => H.filter((c) => c.res === x).length; console.log(`Historial: ${H.length} picks, ${n('g')} ganados, ${n('p')} perdidos, ${n('d')} devueltos, ${n(null)} pendientes`);
  } catch (e) { console.log('Sin actualizar resultados:', e.message); }
  const sin = Object.keys(porJug).filter((n) => !vistos.has(n)); if (sin.length) console.log('Jugadores con cuota y sin proyección:', sin.join('; '));
  // Resumen modelo contra mercado, para vigilar que no se separen
  const dif = []; for (const p of props) for (const [L, , , j, , firme] of cq[`j-${p.id}-${p.m}`] || []) if (firme && p.alt[L] != null) dif.push(p.alt[L] - j);
  if (dif.length) console.log(`Modelo contra mercado en ${dif.length} líneas: diferencia media ${(100 * dif.reduce((a, b) => a + b, 0) / dif.length).toFixed(1)} puntos, absoluta ${(100 * dif.reduce((a, b) => a + Math.abs(b), 0) / dif.length).toFixed(1)}`);
  console.log(`Jornada ${dia}: ${partidos.length} partidos, ${props.length} proyecciones, datos hasta ${hasta}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
