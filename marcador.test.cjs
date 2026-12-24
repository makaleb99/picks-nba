'use strict';
const a = require('node:assert'), M = require('./web/marcador.js'), R = require('./resultados.cjs');
const C = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm'];
const keys = ['minutes', 'points', 'fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted', 'rebounds', 'assists', 'turnovers', 'steals', 'blocks', 'offensiveRebounds'];
const st = ['30', '20', '8-15', '2-6', '2-3', '7', '5', '1', '2', '1', '1'], eq = (b) => ({ statistics: [{ keys, athletes: [...[1, 2, 3, 4, 5].map((i) => ({ athlete: { id: String(b + i) }, stats: st })), { athlete: { id: String(b + 9) }, didNotPlay: true, stats: [] }] }] });
const juego = (fin) => ({ header: { competitions: [{ status: { type: { completed: fin } }, competitors: [{ homeAway: 'home', linescores: [30, 25, 20, 25].map((x) => ({ displayValue: String(x) })) }, { homeAway: 'away', linescores: [20, 25, 30, 20].map((x) => ({ displayValue: String(x) })) }] }] }, boxscore: { players: [eq(10), eq(20)] } });
a.equal(M.leer(juego(false), C), null); a.equal(M.leer({}, C), null);
const g = M.leer(juego(true), C); a.deepEqual(g.slice(0, 2), [[30, 55, 100], [20, 45, 95]]); a.deepEqual(g[2][11], [20, 7, 5, 2, 1, 1, 15, 8, 6, 2, 3, 2]);
const v = (k, m, x = {}) => M.valor({ k, m, ...x }, g, C);
a.equal(v('j-11-sb', 'sb'), 3); a.equal(v('j-11-t2a', 't2a'), 9); a.equal(v('j-19-pts', 'pts'), 'fuera');
a.equal(v('e-1-X-hcp-t1', 'hcp', { et: 't1', casa: false }), -10); a.equal(v('e-1-X-total-final', 'total', { et: 'final', casa: true }), 195);
const h = [{ k: 'j-11-pts', m: 'pts', L: 19.5, l: 'o', ini: '2026-12-23T00:00:00Z', res: null }]; R.provisional(h, (c) => M.valor(c, g, C)); a.equal(h[0].res, 'g'); a.equal(h[0].prov, true);
R.calificar(h, () => 18, Date.parse('2026-12-24')); a.equal(h[0].res, 'p'); a.equal(h[0].prov, undefined); // el dato oficial corrige
console.log('Marcador: pruebas pasadas');
