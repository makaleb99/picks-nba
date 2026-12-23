// Pruebas del registro de resultados. Ejecutar: node resultados.test.cjs (datos inventados)
'use strict';
const assert = require('node:assert'), R = require('./resultados.cjs');
const F = { dia: '2026-01-02', pesoModelo: 0.35, partidos: [{ id: '9', hora: '2026-01-03T01:00:00Z', local: 'AAA', visita: 'BBB', ganaLocal: 0.5, alt: { final: { hcpL: { '-2.5': 0.6, 2.5: 0.4 }, hcpV: {} }, t1: {}, c1: {} } }],
  inicio: '2025-09-01', campos: ['pts'], jugadores: { 1: { n: 'Uno', eq: 'AAA', rival: 'BBB', partido: '9', j: Array.from({ length: 20 }, (_, i) => ['2025-12-01', 'X', 1, 30, i % 4 ? 25 : 10]) } }, props: [{ id: '1', m: 'pts', alt: { 20.5: 0.6, 21.5: 0.55 } }],
  cq: { 'j-1-pts': [[20.5, 1.95, null, 0.53, 5, 1, {}], [21.5, 2.0, null, 0.51, 5, 1, {}]], 'e-9-AAA-hcp-final': [[2.5, 1.9, 1.9, 0.5, 9, 1, {}]] } };
const antes = +new Date('2026-01-02T20:00:00Z'), luego = +new Date('2026-01-03T12:00:00Z');
let h = R.registrar([], F, antes);
assert.strictEqual(h.filter((c) => c.k === 'j-1-pts').length, 1, 'un pick por jugador');
F.jugadores[1].j[0][0]='2025-12-02';
const flojo = structuredClone(F); flojo.jugadores[1].j.forEach((z, i) => { z[4] = i % 5 < 3 ? 25 : 10; });
assert.strictEqual(R.registrar([], flojo, antes).filter((c) => c.k === 'j-1-pts').length, 0, '6 de 10 no tiene respaldo');
assert.strictEqual(R.registrar(h, F, antes).length, h.length, 'repetir no duplica');
assert.deepStrictEqual(R.registrar(h, { ...F, cq: {} }, luego), h, 'empezado el partido, no cambia');
const c = (x) => ({ ini: '2026-01-03T01:00:00Z', L: 2, l: 'o', q: 2, res: null, ...x }), cal = (x, v) => R.calificar([c(x)], () => v, luego)[0].res;
assert.strictEqual(cal({}, 3), 'g'); assert.strictEqual(cal({}, 1), 'p'); assert.strictEqual(cal({}, 2), 'd', 'empate con la línea se devuelve');
assert.strictEqual(cal({ l: 'u' }, 1), 'g'); assert.strictEqual(cal({}, 'fuera'), 'd'); assert.strictEqual(cal({}, null), null);
assert.strictEqual(cal({ L: -2.5 }, -2), 'g', 'hándicap +2.5 perdiendo por 2 cubre');
console.log('Pruebas de resultados: bien');
