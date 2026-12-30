// Descarga datos, proyecta los próximos partidos y escribe web/feed.json. Uso: node generar-feed.cjs
// Lee cuotas.json, que escribe cuotas-oddspapi.cjs. Campos: jugador o equipo, mercado, etapa, linea, over, under (Bet365),
// justo (probabilidad de "over" en el mercado, sin margen), casas, firme, otras {casa: [over, under]}, hora.
// Mercados de equipo: 'gana' (linea 0), 'hcp', 'total', 'eq'. En 'gana' y 'hcp', over = gana o cubre.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const M = require('./motor-nba.cjs'), S = require('./simulador-partido.cjs'), R = require('./resultados.cjs'), C = require('./web/contexto.js'), Le = require('./web/lesiones.js'), A = require('./aprender.cjs');
const BASE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/';
const LOCAL = process.env.DATOS_DIR; // carpeta con los CSV ya descargados, para pruebas
const AHORA = process.env.AHORA ? new Date(process.env.AHORA) : new Date();
const norma = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’]/g, '').replace(/-/g, ' ').split(/\s+/).filter((x) => x && !['jr', 'sr', 'ii', 'iii', 'iv'].includes(x)).sort().join(' ');
const MARGEN_UN_LADO = 1.06; // margen supuesto cuando solo se conoce un lado de la cuota
const TITULARES_MIN = 18;
const { conservar } = require('./conservar.cjs');
const Ra = require('./rastreo.cjs'), Ma = require('./web/marcador.js');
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

// Lo último publicado, más las copias que se indiquen en PREVIO (rutas separadas por coma)
async function feedsPrevios() {
  const a = [];
  if (process.env.FEED_PUBLICADO) try { const r = await fetch(process.env.FEED_PUBLICADO + '?' + Date.now(), { signal: AbortSignal.timeout(30000) }); if (r.ok) a.push(await r.json()); else console.log('Sin feed publicado:', r.status); } catch (e) { console.log('Sin feed publicado:', e.message); }
  for (const f of (process.env.PREVIO || '').split(',').filter(Boolean)) try { a.push(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { console.log('Sin copia previa:', e.message); }
  return a;
}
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
  const X = C.crear(), porDia = new Map(), totEq = {}; // contexto: ausencias y rival
  const hist = new Map(), L = {}, sum = (k, v) => { L[k] = (L[k] || 0) + v; };
  for (const r of jug.filter((x) => sirve(x) && +x.minutes > 0).sort((a, b) => a.game_date.localeCompare(b.game_date))) {
    const j = { gid: r.game_id, fecha: r.game_date, eq: r.team_abbreviation, rival: r.opponent_team_abbreviation, casa: r.home_away === 'home',
      min: +r.minutes, fga: +r.field_goals_attempted, fgm: +r.field_goals_made, tpa: +r.three_point_field_goals_attempted, tpm: +r.three_point_field_goals_made,
      fta: +r.free_throws_attempted, ftm: +r.free_throws_made, reb: +r.rebounds, ast: +r.assists, stl: +r.steals, blk: +r.blocks, tov: +r.turnovers, pts: +r.points };
    if (!hist.has(r.athlete_id)) hist.set(r.athlete_id, { nombre: r.athlete_display_name, juegos: [], pos: C.posicion(r.athlete_position_abbreviation) });
    hist.get(r.athlete_id).juegos.unshift(j);
    if (!porDia.has(j.fecha)) porDia.set(j.fecha, []);
    porDia.get(j.fecha).push({ ...j, id: r.athlete_id, a2: j.fga - j.tpa, a3: j.tpa, pos: C.posicion(r.athlete_position_abbreviation) });
    const te = (totEq[j.gid + j.eq] ??= { min: 0, uso: 0, reb: 0, fgm: 0, rival: j.gid + j.rival }); te.min += j.min; te.uso += j.fga + 0.44 * j.fta + j.tov; te.reb += j.reb; te.fgm += j.fgm;
    sum('min', j.min); sum('a2', j.fga - j.tpa); sum('m2', j.fgm - j.tpm); sum('a3', j.tpa); sum('m3', j.tpm);
    for (const k of ['fta', 'ftm', 'reb', 'ast', 'stl', 'blk', 'tov']) sum(k, j[k]);
  }
  for (const filas of porDia.values()) X.dia(filas);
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
  const partidos = hoy.map((x) => ({ id: x.game_id, hora: new Date(x.date).toISOString(), local: x.home_abbreviation, visita: x.away_abbreviation })); // el marcador se simula más abajo, cuando ya se sabe quién falta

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
  // Quién juega: probabilidad de faltar por juegos seguidos sin jugar, corregida con las cuotas publicadas
  const rotacion = {}, les = process.env.LESIONES ? JSON.parse(fs.readFileSync(process.env.LESIONES, 'utf8')) : process.env.HASTA ? null : await Le.descargar();
  console.log(les ? `Lesiones: ${Object.keys(les).length} jugadores en el reporte de ESPN` : 'Lesiones: sin reporte, se usa la estimación propia');
  for (const p of partidos) {
    const conLinea = new Set(cuotas.filter((c) => c.jugador && Math.abs(new Date(p.hora) - c.ini) < 3 * 36e5).map((c) => norma(c.jugador)));
    const R = [p.local, p.visita].flatMap((e) => X.rotacion(e, dia).map((r) => ({ ...r, eq: e, n: hist.get(r.id).nombre }))), hay = R.filter((r) => conLinea.has(norma(r.n))).length >= 8;
    for (const r of R) {
      const linea = conLinea.has(norma(r.n));
      if (hay && linea) r.p = Math.min(r.p, 0.1); // una casa ya abrió sus líneas: se espera que juegue
      else if (hay && r.v[0] >= 24 && r.v[1] >= 12) r.p = Math.max(r.p, 0.5); // figura sin líneas cuando los demás sí tienen: en duda
      r.p0 = r.p; r.li = linea ? 1 : 0; // para que la app pueda corregir con un reporte más fresco
      if (les) r.p = Le.corregir(r.p, les[r.id], dia, linea);
      const f = new Set(hist.get(r.id).juegos.filter((g) => g.fecha >= inicio && g.eq === r.eq).map((g) => g.fecha));
      (rotacion[r.eq] ??= []).push({ id: r.id, n: r.n, p: red(r.p, 2), p0: red(r.p0, 2), li: r.li, racha: r.racha, sl: hay && !linea ? 1 : 0, les: les?.[r.id] ? les[r.id].slice(0, 2) : null, v: r.v.map((x) => red(x, 2)), f: [...f] });
    }
  }
  for (const e in rotacion) rotacion[e].sort((a, b) => b.v[0] - a.v[0]);
  // Marcadores. Las bajas solo cuentan con reporte de lesiones: adivinándolas no mejoró
  const eqs = { liga: Object.fromEntries(Object.entries(lg).map(([k, v]) => [k, red(v, 5)])), pf: {}, base: {} }, corto5 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, red(v, 5)]));
  for (const p of partidos) {
    for (const e of [p.local, p.visita]) { eqs.pf[e] = { at: corto5(PE[e].at), de: corto5(PE[e].de) }; eqs.base[e] = red(C.impacto(X.baseEquipo(e)), 3); }
    const f = (e) => C.faltaEquipo(rotacion[e] || [], eqs.base[e]); p.sem = semilla(p.id);
    Object.assign(p, S.proyectar(eqs.pf[p.local], eqs.pf[p.visita], eqs.liga, p.sem, les ? C.margenBajas(f(p.local), f(p.visita)) : 0));
  }
  console.log('Bajas en marcadores:', partidos.filter((p) => Math.abs(p.bj) >= 1).map((p) => `${p.visita}@${p.local} ${p.bj > 0 ? p.local : p.visita} +${Math.abs(p.bj)}`).join('; ') || 'sin cambios de 1 punto o más');
  // Oportunidades mientras está en cancha: % de jugadas que termina él, % de rebotes disponibles que toma, % de canastas de compañeros que asiste
  const oportunidad = (js) => {
    const s = { m: 0, u: 0, U: 0, r: 0, R: 0, a: 0, A: 0 };
    for (const j of js) { const t = totEq[j.gid + j.eq], o = totEq[t.rival]; if (!o) continue; const q = j.min / (t.min / 5); s.u += j.fga + 0.44 * j.fta + j.tov; s.U += t.uso * q; s.r += j.reb; s.R += (t.reb + o.reb) * q; s.a += j.ast; s.A += t.fgm * q - j.fgm; }
    return [s.u / s.U, s.r / s.R, s.a / s.A].map((x) => (Number.isFinite(x) ? red(100 * x, 1) : null));
  };
  const pot = process.env.HASTA ? null : await Ra.actualizar(temporada); // rebotes y asistencias potenciales: van al final de cada juego
  for (const [id, h] of hist) {
    const u = h.juegos[0], p = partidos.find((x) => x.local === u.eq || x.visita === u.eq);
    if (!p || !fechasEq[u.eq].slice(0, 2).includes(u.fecha)) continue; // no jugó en los últimos 2 del equipo
    const pf = M.perfilJugador(h.juegos.slice(0, 82), liga); if (!pf || pf.min < TITULARES_MIN) continue;
    const casa = p.local === u.eq, rival = casa ? p.visita : p.local;
    const riv = X.rival(rival, h.pos), base = X.base(id), sem = semilla(id + p.id), aj = C.ajuste(pf.min, C.vacante(rotacion[u.eq] || [], id, base), riv);
    const sim = M.simularJugador(pf, { minProyectados: aj.min, rival: aj.f }, sem), esta = h.juegos.filter((g) => g.fecha >= inicio);
    const corto = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, red(v, 4)]));
    const ver = h.juegos.filter((g, n) => n < 20 || g.fecha >= inicio || g.rival === rival);
    jugadores[id] = { n: h.nombre, eq: u.eq, rival, casa, partido: p.id, fuera: (rotacion[u.eq] || []).some((r) => r.id === id && r.p >= 0.9) ? 1 : 0, min: red(aj.min, 1), pos: h.pos, pf: { ...pf, tasas: corto(pf.tasas) }, base: corto(base), riv: { liga: corto(riv.liga), pos: corto(riv.pos) }, sem, op: esta.length >= 5 ? [oportunidad(esta), oportunidad(esta.slice(0, 5))] : null, j: ver.map((g) => [g.fecha, g.rival, g.casa ? 1 : 0, Math.round(g.min), ...CAMPOS.map((c) => g[c]), ...(g.fecha >= inicio ? Ra.de(pot, g.fecha, g.eq, h.nombre) : [null, null])]) };
    for (const [k, v] of Object.entries(VALOR)) {
      const u10 = h.juegos.slice(0, 10).map(v), linea = Math.floor(u10.reduce((a, b) => a + b, 0) / u10.length) + 0.5, alt = M.tablaMercado(sim[k], k, linea);
      const cs = (porJug[norma(h.nombre)] || []).filter((c) => c.mercado === k && Math.abs(new Date(p.hora) - c.ini) < 3 * 36e5); if (cs.length) { cq[`j-${id}-${k}`] = cs.map(fila); vistos.add(norma(h.nombre)); }
      props.push({ id, m: k, linea, alt });
    }
  }
  const hasta = previos.at(-1).fecha;
  const out = { generado: AHORA.toISOString(), datosHasta: hasta, dia, pesoModelo: w, margenUnLado: MARGEN_UN_LADO, inicio, campos: CAMPOS, partidos, equipos: Object.fromEntries(Object.entries(equipos).filter(([e]) => rivalDe[e]).map(([e, a]) => [e, a.filter((g, i) => i < 20 || g[0] >= inicio || g[1] === rivalDe[e])])), permite, eqs, rotacion, lesiones: !!les, jugadores, props, cq, horaCuotas: cuotas.filter((c) => partidos.some((x) => Math.abs(new Date(x.hora) - c.ini) < 3 * 36e5)).reduce((a, c) => (c.hora > a ? c.hora : a), '') || null };
  if (partidos.length && !props.length) throw new Error('Hay partidos pero ninguna proyección: no se publica');
  fs.mkdirSync(path.join(__dirname, 'web'), { recursive: true });
  let pub = out; if (!process.env.HASTA) try { pub = conservar(out, await feedsPrevios(), +AHORA, diaCR(AHORA)); } catch (e) { console.log('Sin conservar partidos empezados:', e.message); }
  console.log(`En la app: ${pub.partidos.length} partidos del ${pub.dia}, ${pub.partidos.filter((g) => new Date(g.hora) <= AHORA).length} ya empezados`);
  fs.writeFileSync(path.join(__dirname, 'web', 'feed.json'), JSON.stringify(pub));
  // El mismo motor en el teléfono, para recalcular cuando la persona marca quién no juega
  fs.writeFileSync(path.join(__dirname, 'web', 'motor.js'), `window.Motor = (() => { const module = {};\n${fs.readFileSync(path.join(__dirname, 'motor-nba.cjs'), 'utf8')}\nreturn module.exports; })();\nwindow.Partido = (() => { const module = {}, require = () => window.Motor;\n${fs.readFileSync(path.join(__dirname, 'simulador-partido.cjs'), 'utf8')}\nreturn module.exports; })();\n`);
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
  // Partidos de los últimos 40 días y de la jornada (también los ya empezados) para anotar picks a mano: {id: [hora, local, visita, jugadores local, jugadores visita]}
  const RG = { p: {}, j: {} }, hoyCR = diaCR(AHORA), finR = dia && dia > hoyCR ? dia : hoyCR;
  for (const x of cal) { const f = diaCR(x.date); if (f >= desde && f <= finR && PE[x.home_abbreviation] && PE[x.away_abbreviation]) RG.p[x.game_id] = [new Date(x.date).toISOString(), x.home_abbreviation, x.away_abbreviation, [], []]; }
  for (const r of jug) if (RG.p[r.game_id] && +r.minutes > 0) RG.p[r.game_id][r.home_away === 'home' ? 3 : 4].push(r.athlete_id);
  for (const [id, h] of hist) if (h.juegos[0].fecha >= inicio) RG.j[id] = [h.nombre, h.juegos[0].eq];
  fs.writeFileSync(path.join(__dirname, 'web', 'registro.json'), JSON.stringify(RG));

  // Registro de picks y resultados. Si falla, la app se publica igual
  try {
    const HF = path.join(__dirname, 'historial', 'picks.json'); let H = []; try { H = JSON.parse(fs.readFileSync(HF, 'utf8')); } catch { /* primera vez */ }
    H = R.registrar(H, out, +AHORA);
    const seg = A.capturar(out, +AHORA); // todas las líneas, no solo los picks
    const pj = new Set([...H.filter((c) => !c.res || c.prov), ...seg].map((c) => c.partido)), cajas = {}, marc = {};
    for (const r of jug) if (pj.has(r.game_id)) (cajas[r.game_id] ??= {})[r.athlete_id] = +r.minutes > 0 ? { fga: +r.field_goals_attempted, fgm: +r.field_goals_made, tpa: +r.three_point_field_goals_attempted, tpm: +r.three_point_field_goals_made, fta: +r.free_throws_attempted, ftm: +r.free_throws_made, reb: +r.rebounds, ast: +r.assists, stl: +r.steals, blk: +r.blocks, tov: +r.turnovers, pts: +r.points } : null;
    for (const x of cal) if (pj.has(x.game_id) && x.status_type_completed.toLowerCase() === 'true') marc[x.game_id] = [val(x.home_linescores), val(x.away_linescores)];
    const valor = (c) => {
      const mk = marc[c.partido]; if (!mk) return null;
      if (c.k[0] === 'j') { const b = cajas[c.partido]; if (!b) return null; const j = b[c.k.split('-')[1]]; return j ? VALOR[c.m](j) : 'fuera'; }
      const n = { c1: 1, t1: 2, final: 99 }[c.et], t = (q) => q.slice(0, n).reduce((a, b) => a + b, 0); if (mk[0].length < 4) return null;
      return c.casa ? t(mk[0]) - t(mk[1]) : t(mk[1]) - t(mk[0]);
    };
    R.calificar(H, valor, +AHORA);
    // Partidos ya terminados sin dato oficial: resultado provisional de ESPN, que la próxima corrida confirma
    const prov = {}; if (!process.env.HASTA) await Promise.all([...new Set(H.filter((c) => (!c.res || c.prov) && +AHORA - new Date(c.ini) > 2 * 36e5).map((c) => c.partido))].map(async (id) => { prov[id] = await Ma.descargar(id, CAMPOS); }));
    const np = R.provisional(H, (c) => (prov[c.partido] ? Ma.valor(c, prov[c.partido], CAMPOS) : null)); if (np) { const h = H.filter((c) => c.prov), g = h.filter((c) => c.res === 'g'), pe = h.filter((c) => c.res === 'p'); console.log(`Provisionales de ESPN: ${g.length} ganados, ${pe.length} perdidos, ${h.length - g.length - pe.length} devueltos, neto ${(g.reduce((a, c) => a + c.q - 1, 0) - pe.length).toFixed(2)} unidades`); }
    A.calificar(seg, valor, +AHORA); console.log(A.resumen());
    H.sort((a, b) => a.ini.localeCompare(b.ini) || b.ev - a.ev);
    fs.mkdirSync(path.dirname(HF), { recursive: true }); fs.writeFileSync(HF, '[\n' + H.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n');
    fs.writeFileSync(path.join(__dirname, 'web', 'resultados.json'), JSON.stringify(H));
    const n = (x) => H.filter((c) => c.res === x).length; console.log(`Historial: ${H.length} picks, ${n('g')} ganados, ${n('p')} perdidos, ${n('d')} devueltos, ${n(null)} pendientes`);
  } catch (e) { console.log('Sin actualizar resultados:', e.message); }
  const sin = Object.keys(porJug).filter((n) => !vistos.has(n)); if (sin.length) console.log('Jugadores con cuota y sin proyección:', sin.join('; '));
  // Resumen modelo contra mercado, para vigilar que no se separen
  const dif = []; for (const p of props) for (const [L, , , j, , firme] of cq[`j-${p.id}-${p.m}`] || []) if (firme && p.alt[L] != null) dif.push(p.alt[L] - j);
  if (dif.length) console.log(`Modelo contra mercado en ${dif.length} líneas: diferencia media ${(100 * dif.reduce((a, b) => a + b, 0) / dif.length).toFixed(1)} puntos, absoluta ${(100 * dif.reduce((a, b) => a + Math.abs(b), 0) / dif.length).toFixed(1)}`);
  const fuera = Object.entries(rotacion).flatMap(([e, a]) => a.filter((r) => r.p >= 0.45 && r.v[0] >= 24).map((r) => `${r.n} (${e}, ${Math.round(100 * r.p)}%)`)); console.log('Posibles bajas importantes:', fuera.join('; ') || 'ninguna');
  console.log(`Jornada ${dia}: ${partidos.length} partidos, ${props.length} proyecciones, datos hasta ${hasta}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
