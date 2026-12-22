// Revisa qué cuotas permite la clave de OddsPapi. Gasta 3 consultas. Nunca imprime la clave: estos registros son públicos.
'use strict';
const CLAVE = process.env.ODDSPAPI_KEY, BASE = 'https://api.oddspapi.io/v4';
const limpio = (t) => String(t).split(CLAVE).join('***');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function pedir(ruta, q = {}) {
  await espera(1200);
  const u = new URL(BASE + ruta); for (const [k, v] of Object.entries({ ...q, apiKey: CLAVE })) u.searchParams.set(k, v);
  let r, t; try { r = await fetch(u); t = await r.text(); } catch { throw new Error(`${ruta}: sin conexión`); }
  if (!r.ok) throw new Error(`${ruta} respondió ${r.status}: ${limpio(t).slice(0, 300)}`);
  return JSON.parse(t);
}
const lista = (x) => (Array.isArray(x) ? x : x.data || Object.values(x));
async function main() {
  if (!CLAVE) throw new Error('Falta el secreto ODDSPAPI_KEY');
  const c = await pedir('/account'), subs = c.subscriptions || [];
  for (const s of subs) {
    const b = Object.keys(s.bookmakers || {});
    console.log('PLAN', JSON.stringify({ activo: s.is_active, limite: s.request_limit, usadas: s.request_count, deportes: s.sport_ids, casas: b.length, bet365: Object.fromEntries(b.filter((x) => /bet365/i.test(x)).map((x) => [x, s.bookmakers[x]])), lista: b.slice(0, 60) }));
  }
  const mercados = lista(await pedir('/markets', { language: 'en' })).filter((m) => m.sportId === 11), M = new Map(mercados.map((m) => [String(m.marketId), m]));
  const hoy = new Date(), dia = (n) => new Date(+hoy + n * 864e5).toISOString().slice(0, 10);
  const F = lista(await pedir('/fixtures', { sportId: 11, from: dia(0), to: dia(2) })).filter((f) => /^NBA$/i.test(f.tournamentName || ''));
  console.log('PARTIDOS', F.length, JSON.stringify(F.slice(0, 12).map((f) => [f.fixtureId, f.participant1Name, f.participant2Name, f.startTime, f.hasOdds])));
  const f = F.find((x) => x.hasOdds && new Date(x.startTime) > hoy) || F.find((x) => x.hasOdds); if (!f) return console.log('Ningún partido con cuotas');
  const o = await pedir('/odds', { fixtureId: f.fixtureId, verbosity: 3, language: 'en' });
  console.log('CASAS CON CUOTAS', Object.entries(o.bookmakerOdds || {}).map(([k, b]) => k + ':' + Object.keys(b.markets || {}).length).join(' '));
  for (const [casa, b] of Object.entries(o.bookmakerOdds || {}).sort((x, y) => (y[0] === 'bet365') - (x[0] === 'bet365') || Object.keys(y[1].markets || {}).length - Object.keys(x[1].markets || {}).length).slice(0, 2)) {
    const G = {};
    for (const [id, m] of Object.entries(b.markets || {})) {
      const x = M.get(id) || {}, k = [x.marketName || '?', x.period, x.marketType, x.playerProp ? 'jugador' : ''].join(' | '), g = (G[k] ??= { ids: 0, ej: [] }); g.ids++;
      for (const [oid, out] of Object.entries(m.outcomes || {})) for (const p of Object.values(out.players || {})) if (g.ej.length < 4) g.ej.push([id, x.handicap, (x.outcomes || []).find((y) => String(y.outcomeId) === oid)?.outcomeName, p.bookmakerOutcomeId, p.playerName, p.price, p.active, p.mainLine]);
    }
    console.log('CASA', casa, Object.keys(b.markets || {}).length, 'mercados'); for (const [k, g] of Object.entries(G)) console.log(' ', k, g.ids, JSON.stringify(g.ej));
  }
}
main().catch((e) => { console.error(limpio(e.message)); process.exit(1); });
