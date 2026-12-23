'use strict';
const assert = require('node:assert'), C = require('./web/contexto.js'), M = require('./motor-nba.cjs');
const nada = { liga: {}, pos: {} }, pf = { min: 32, sdMin: 5, tasas: { a2: .3, a3: .15, fta: .12, reb: .15, ast: .12, stl: .03, blk: .015, tov: .06 }, p2: .53, p3: .36, ftp: .78 };
const estrella = { id: 'E', p: 1, v: [35, 28, 14, 6, 9, 8, 6, 1, 1, 3] }, vac = (p) => C.vacante([{ ...estrella, p }], 'x', {});
// Si falta la estrella, los demás producen más; si vuelve, menos
for (const m of ['pts', 'reb', 'ast', 'pra', 'fga']) {
  assert(C.escenario(pf, vac(1), nada, m).total > 1.03, m); assert(C.escenario(pf, C.vacante([], 'x', { min: 35, pts: 28, a2: 14, a3: 6, reb: 8, ast: 6 }), nada, m).total < 0.97, m);
  assert(C.escenario(pf, vac(0.5), nada, m).total < C.escenario(pf, vac(1), nada, m).total);
}
assert.strictEqual(C.escenario(pf, vac(0), nada, 'pts').total, 1);
assert.strictEqual(C.vacante([estrella], 'E', {}).pts, 0, 'un jugador no se cuenta como su propio ausente');
assert(C.escenario(pf, {}, { liga: { reb: .08 }, pos: { reb: .1 } }, 'reb').rival > 1.02);
assert.strictEqual(C.signo({ total: 1.1 }, 'o'), 'a'); assert.strictEqual(C.signo({ total: 1.1 }, 'u'), 'c'); assert.strictEqual(C.signo(null, 'o'), 'n');
// La media analítica coincide con la simulación
const a = C.ajuste(pf.min, vac(1), nada), s = M.simularJugador(pf, { minProyectados: a.min, rival: a.f }, 4), prom = (x) => x.reduce((p, q) => p + q, 0) / x.length;
for (const m of ['pts', 'reb', 'pra', 'fga', 'sb']) assert(Math.abs(prom(s[m]) / C.media(pf, a.min, a.f, m) - 1) < 0.03, m);
// Ausencias: quien no jugó el último queda como duda, y no se usa nada del día proyectado
const X = C.crear(), fila = (id, n, eq) => ({ id, gid: 'g' + n, fecha: `2026-11-${String(n).padStart(2, '0')}`, eq, rival: eq === 'A' ? 'B' : 'A', pos: 'G', min: 30, pts: 15, a2: 8, a3: 4, fta: 3, reb: 5, ast: 4, stl: 1, blk: 0, tov: 2 });
for (let n = 1; n <= 12; n++) X.dia([...(n < 12 ? [fila('1', n, 'A')] : []), fila('2', n, 'A'), fila('3', n, 'B')]);
const r = Object.fromEntries(X.rotacion('A', '2026-11-14').map((x) => [x.id, x])); assert.strictEqual(r[1].racha, 1); assert.strictEqual(r[2].racha, 0); assert(r[1].p > r[2].p);
assert(X.base('2').min > 0, 'el juego sin su compañero queda en su historial');
const t = M.tablaMercado(s.pts, 'pts', 18.5); assert(t[15.5] > t[18.5] && t[18.5] > t[21.5]);
// Bajas en el marcador: sin una estrella el equipo pierde margen; un suplente casi no cuenta; hay un tope
const suplente = [18, 5, 2.5, 2, .8, 2.5, 1, .4, .2, .8], fe = (v, p = 1) => C.faltaEquipo([{ p, v }], 0);
assert(C.margenBajas(fe(estrella.v), 0) < -2, 'falta la estrella local'); assert(C.margenBajas(0, fe(estrella.v)) > 2);
assert(Math.abs(C.margenBajas(fe(suplente), 0)) < 0.7, 'suplente'); assert.strictEqual(C.margenBajas(200, 0), -8);
assert.strictEqual(C.margenBajas(fe(estrella.v), C.impacto(estrella.v)), 0, 'bajas parejas se anulan');
// Reporte de lesiones
const Le = require('./web/lesiones.js'), at = (n) => ({ links: [{ href: `https://x/player/_/id/${n}/a` }] });
const le = Le.leer({ injuries: [{ injuries: [{ status: 'Out', date: '2026-12-22', athlete: at(7), details: { returnDate: '2026-12-29' } }, { status: 'Day-To-Day', date: '2026-12-22', athlete: at(8) }, { status: 'Out', date: 'x', athlete: {} }] }] });
assert.deepStrictEqual(le, { 7: ['fuera', '2026-12-29', '2026-12-22'], 8: ['duda', null, '2026-12-22'] });
assert(Le.corregir(0.09, le[7], '2026-12-23', true) > 0.9 && Le.corregir(0.09, le[7], '2026-12-29', false) < 0.9 && Le.corregir(0.09, null, 'x', true) <= 0.05);
console.log('Contexto: pruebas pasadas');
