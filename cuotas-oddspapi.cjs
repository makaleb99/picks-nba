// Descarga cuotas de OddsPapi y escribe cuotas.json. Cuida el límite mensual y nunca imprime la clave (los registros son públicos).
// Cada partido gasta 1 consulta y trae todas las casas. .cache-cuotas/ se conserva entre ejecuciones.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const CLAVE = process.env.ODDSPAPI_KEY, BASE = 'https://api.oddspapi.io/v4', DIR = path.join(__dirname, '.cache-cuotas');
const RESERVA = 10, H = 36e5, AHORA = Date.now(), FORZAR = Math.min(15, Math.max(0, parseInt(process.env.FORZAR, 10) || 0));
const PRINCIPAL = 'bet365'; // casa cuyo precio se muestra
const VISIBLES = { bet365: 'Bet365', pinnacle: 'Pinnacle', draftkings: 'DraftKings', fanduel: 'FanDuel', betano: 'Betano', betsson: 'Betsson', '1xbet': '1xBet', '888sport': '888sport', betmgm: 'BetMGM', caesars: 'Caesars' };
const FUERA = /prizepicks|underdog|sleeper|predict|polymarket|kalshi|-ex$|exchange|sx\.bet|novig|prophet|anybet|\+/i; // no son casas con margen comparable
const JUG = { points: 'pts', rebounds: 'reb', assists: 'ast', '3pointers': 'tpm', ptsassreb: 'pra', ptsreb: 'pr', ptsass: 'pa', assreb: 'ra', steals: 'stl', blocks: 'blk', stlblo: 'sb', turnovers: 'tov' };
const ETAPA = { result: 'final', p1: 'c1', 'p1+p2': 't1' };
const limpio = (t) => String(t).split(CLAVE).join('***');
const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return d; } };
const guardar = (f, x) => fs.writeFileSync(path.join(DIR, f), JSON.stringify(x));
const lista = (x) => (Array.isArray(x) ? x : x.data || Object.values(x));
const mediana = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

async function pedir(ruta, q = {}) {
  await new Promise((r) => setTimeout(r, 1200));
  const u = new URL(BASE + ruta); for (const [k, v] of Object.entries({ ...q, apiKey: CLAVE })) u.searchParams.set(k, v);
  let r, t; try { r = await fetch(u); t = await r.text(); } catch { throw new Error(`${ruta}: sin conexión`); }
  if (!r.ok) throw new Error(`${ruta} respondió ${r.status}: ${limpio(t).slice(0, 200)}`);
  return JSON.parse(t);
}

// Reduce la respuesta a filas por mercado y línea: {t, m, e, L, n: jugador|null, c: {casa: [over, under]}}
// En hándicap y ganador, over = local
function compactar(o, M) {
  const F = new Map();
  for (const [casa, b] of Object.entries(o.bookmakerOdds || {})) {
    if (FUERA.test(casa) || b.suspended || b.bookmakerIsActive === false) continue;
    for (const [id, m] of Object.entries(b.markets || {})) {
      const x = M[id]; if (!x || m.marketActive === false) continue;
      for (const [oid, out] of Object.entries(m.outcomes || {})) {
        const lado = x.o[oid]; if (lado == null) continue;
        for (const p of Object.values(out.players || {})) {
          if (p.active === false || !(p.price > 1)) continue;
          if (x.t === 'j' && !p.playerName) continue;
          const n = x.t === 'j' ? p.playerName : null, k = [x.t, x.m, x.e, x.L, n].join('|');
          if (!F.has(k)) F.set(k, { t: x.t, m: x.m, e: x.e, L: x.L, n, c: {} });
          (F.get(k).c[casa] ??= [null, null])[lado] = p.price;
        }
      }
    }
  }
  return [...F.values()];
}
function mapaMercados(a) {
  const M = {};
  for (const m of a) {
    if (m.sportId !== 11) continue;
    const e = ETAPA[m.period]; if (!e) continue;
    const t = m.marketType || ''; let x = null;
    if (m.playerProp) { const j = t.match(/^playertotals-(.+)$/); if (j && JUG[j[1]] && e === 'final') x = { t: 'j', m: JUG[j[1]] }; }
    else if (t === 'moneyline' && e === 'final') x = { t: 'e', m: 'gana' };
    else if (t === 'spreads') x = { t: 'e', m: 'hcp' };
    else if (t === 'totals') x = { t: 'e', m: 'total' };
    else if (t === 'teamtotals-team1') x = { t: 'e', m: 'eqL' };
    else if (t === 'teamtotals-team2') x = { t: 'e', m: 'eqV' };
    if (!x) continue;
    const o = {}; for (const y of m.outcomes || []) { const n = String(y.outcomeName).toLowerCase(); o[y.outcomeId] = n === 'over' || n === '1' ? 0 : n === 'under' || n === '2' ? 1 : null; }
    M[m.marketId] = { ...x, e, L: x.m === 'gana' ? 0 : m.handicap, o };
  }
  return M;
}

// Precio justo del mercado: mediana sin margen de las casas que ofrecen ambos lados.
// Bet365 queda fuera: es la casa que se evalúa y no debe opinar sobre su propio precio
function resumir(f0, x) {
  // Una sola versión por marca: bet365.de, bet365.fr, etc. no son casas distintas
  const uno = {}; for (const [k, v] of Object.entries(f0.c)) { const m = k.split('.')[0].replace(/-[a-z]{2}$/, ''); if (!uno[m] || k === m) uno[m] = v; }
  const f = { ...f0, c: uno };
  // Bet365 no ofrece "Menos de" en props de jugador donde juega Mario, aunque la API lo reporte
  if (f.t === 'j' && uno[PRINCIPAL]) uno[PRINCIPAL] = [uno[PRINCIPAL][0], null];
  const pares = new Map(), solo = [[], []];
  for (const [casa, [a, b]] of Object.entries(f.c)) {
    if (a && b && casa !== PRINCIPAL) { const mg = 1 / a + 1 / b; if (mg > 1 && mg < 1.15) pares.set(`${a}|${b}`, (1 / a) / mg); }
    if (a) solo[0].push(1 / a); if (b) solo[1].push(1 / b);
  }
  let justo = null, firme = pares.size >= 3;
  if (pares.size >= 2) justo = mediana([...pares.values()]);
  else if (pares.size) justo = [...pares.values()][0];
  else if (solo[0].length) justo = mediana(solo[0]) / 1.07;
  else if (solo[1].length) justo = 1 - mediana(solo[1]) / 1.07;
  if (justo == null || justo < 0.2 || justo > 0.8) return null;
  const otras = {}; for (const [s, n] of Object.entries(VISIBLES)) if (f.c[s]) otras[n] = f.c[s];
  const p = f.c[PRINCIPAL] || [null, null], r = { linea: f.L, over: p[0], under: p[1], justo: +justo.toFixed(4), casas: pares.size, firme, otras, etapa: f.e, hora: x.hora, ini: x.ini };
  if (f.t === 'j') return [{ ...r, jugador: f.n.includes(',') ? f.n.split(',').map((s) => s.trim()).reverse().join(' ') : f.n, mercado: f.m }];
  const inv = Object.fromEntries(Object.entries(otras).map(([k, v]) => [k, [v[1], v[0]]])), vis = { ...r, over: r.under, under: r.over, justo: +(1 - justo).toFixed(4), otras: inv };
  if (f.m === 'gana') return [{ ...r, equipo: x.local, mercado: 'gana' }, { ...vis, equipo: x.visita, mercado: 'gana' }];
  if (f.m === 'hcp') return [{ ...r, equipo: x.local, mercado: 'hcp' }, { ...vis, equipo: x.visita, mercado: 'hcp', linea: -f.L }];
  if (f.m === 'total') return [{ ...r, equipo: x.local, mercado: 'total' }, { ...r, equipo: x.visita, mercado: 'total' }];
  return [{ ...r, equipo: f.m === 'eqL' ? x.local : x.visita, mercado: 'eq' }];
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const odds = leer('odds.json', {});
  try {
    if (!CLAVE) throw new Error('Falta el secreto ODDSPAPI_KEY');
    const s = ((await pedir('/account')).subscriptions || []).find((y) => y.is_active); if (!s) throw new Error('La cuenta no tiene un plan activo');
    let quedan = s.request_limit - s.request_count - RESERVA;
    const corte = new Date(s.valid_from || AHORA); while (+corte <= AHORA) corte.setUTCMonth(corte.getUTCMonth() + 1);
    const dias = Math.max(1, Math.ceil((+corte - AHORA) / (24 * H))), hoy = new Date(AHORA - 6 * H).toISOString().slice(0, 10), uso = leer('uso.json', {});
    let porDia = Math.max(3, Math.floor((quedan + (uso[hoy] || 0)) / dias * 1.3));
    const gasta = async (...a) => { quedan--; uso[hoy] = (uso[hoy] || 0) + 1; guardar('uso.json', { [hoy]: uso[hoy] }); return pedir(...a); };
    console.log(`Consultas: ${s.request_count} de ${s.request_limit} usadas; faltan ${dias} días; tope de hoy ${porDia}, van ${uso[hoy] || 0}`);
    let mer = leer('mercados.json', null);
    if ((!mer?.crudo || AHORA - mer.t > 30 * 24 * H) && quedan > 0) {
      const crudo = lista(await gasta('/markets', { language: 'en' })).filter((m) => m.sportId === 11).map(({ marketId, sportId, period, marketType, playerProp, handicap, outcomes }) => ({ marketId, sportId, period, marketType, playerProp, handicap, outcomes: (outcomes || []).map((y) => ({ outcomeId: y.outcomeId, outcomeName: y.outcomeName })) }));
      mer = { t: AHORA, crudo }; guardar('mercados.json', mer);
      console.log('Props de jugador en la API:', [...new Set(crudo.filter((m) => m.playerProp).map((m) => `${m.marketType}/${m.period}`))].join(' '));
    }
    if (mer?.crudo) mer.M = mapaMercados(mer.crudo); // se rehace siempre: cambiar el mapa no cuesta consultas
    let cal = leer('partidos.json', null);
    if ((!cal || AHORA - cal.t > 3 * 24 * H) && quedan > 0) {
      const d = (n) => new Date(AHORA + n * 24 * H).toISOString().slice(0, 10);
      const f = lista(await gasta('/fixtures', { sportId: 11, from: d(0), to: d(6) })).filter((y) => /^NBA$/i.test(y.tournamentName || ''));
      cal = { t: AHORA, f: f.map((y) => ({ id: y.fixtureId, local: y.participant1Name, visita: y.participant2Name, ini: +new Date(y.startTime) })) }; guardar('partidos.json', cal);
    }
    // Reparto según el calendario: más consultas en las noches con más partidos
    const dcr = (t) => new Date(t - 6 * H).toISOString().slice(0, 10), sem = (cal?.f || []).filter((y) => dcr(y.ini) >= hoy), deHoy = sem.filter((y) => dcr(y.ini) === hoy).length;
    if (sem.length) { const cupo = (quedan + (uso[hoy] || 0)) / dias * Math.min(dias, 7); porDia = Math.max(3, Math.min(deHoy * 2, Math.floor(cupo * deHoy / sem.length)) + 1); }
    console.log(`Partidos de hoy: ${deHoy}; próximos días: ${sem.length}; tope ajustado ${porDia}`);
    const prox = (cal?.f || []).filter((y) => y.ini > AHORA + 5 * 6e4 && y.ini < AHORA + 22 * H).sort((a, b) => a.ini - b.ini);
    for (const x of prox) {
      const v = odds[x.id], falta = (x.ini - AHORA) / H, edad = v ? (AHORA - v.t) / H : 99;
      // Primera consulta apenas entra en las próximas 22 horas; con lo que sobre, otra antes del partido
      const forzado = prox.indexOf(x) < FORZAR && edad > 1; // pedido a mano: los primeros N partidos, sin tope diario
      const toca = !v || (edad > 4 && falta < 5);
      if (quedan <= 0 || (!forzado && (!toca || (uso[hoy] || 0) >= porDia))) continue;
      try { const r = compactar(await gasta('/odds', { fixtureId: x.id, verbosity: 3, language: 'en' }), mer.M); if (r.length) odds[x.id] = { t: AHORA, local: x.local, visita: x.visita, ini: x.ini, r }; console.log(`${x.visita} @ ${x.local}: ${r.length} líneas`); }
      catch (e) { console.log(limpio(e.message)); }
    }
  } catch (e) { console.log('Sin actualizar cuotas:', limpio(e.message)); } // la app se publica igual, con lo que haya guardado
  for (const k in odds) if (odds[k].ini < AHORA) delete odds[k];
  guardar('odds.json', odds);
  const out = Object.values(odds).flatMap((x) => x.r.flatMap((f) => resumir(f, { ...x, hora: new Date(x.t).toISOString() }) || []));
  fs.writeFileSync(path.join(__dirname, 'cuotas.json'), JSON.stringify(out));
  console.log(`cuotas.json: ${out.length} líneas, ${out.filter((c) => c.firme).length} con 3 casas o más, ${out.filter((c) => c.over || c.under).length} en Bet365`);
}
if (require.main === module && process.argv[2] === 'local') { const o = leer('odds.json', {}); fs.writeFileSync(path.join(__dirname, 'cuotas.json'), JSON.stringify(Object.values(o).flatMap((x) => x.r.flatMap((f) => resumir(f, { ...x, hora: new Date(x.t).toISOString() }) || [])))); }
else if (require.main === module) main().catch((e) => { console.error(limpio(e.message)); process.exit(1); });
module.exports = { compactar, mapaMercados, resumir };
