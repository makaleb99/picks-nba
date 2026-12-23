'use strict';
const os = require('node:os'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seg-')); process.env.DIR_SEGUIMIENTO = path.join(d, 'l'); process.env.PEND_SEGUIMIENTO = path.join(d, 'c', 'p.json');
const A = require('./aprender.cjs'), t0 = Date.parse('2026-12-23T20:00:00Z');
const F = { dia: '2026-12-23', partidos: [{ id: 'g', hora: '2026-12-24T00:00:00Z' }], jugadores: { 7: { partido: 'g' }, 8: { partido: 'g', fuera: 1 } }, props: [{ id: '7', m: 'pts', alt: { 19.5: 0.6, 24.5: 0.3 } }, { id: '8', m: 'pts', alt: { 9.5: 0.5 } }],
  cq: { 'j-7-pts': [[24.5, 3, null, 0.3, 4, 1, { A: [3, null] }], [19.5, 1.8, 2, 0.52, 4, 1, { A: [1.8, 2], B: [1.9, 1.95] }]], 'j-8-pts': [[9.5, 1.9, 1.9, 0.5, 3, 1, {}]] } };
let p = A.capturar(F, t0); assert.strictEqual(p.length, 1); assert.deepStrictEqual([p[0].L, p[0].modelo, p[0].cuotaMas, p[0].cuotaMenos], [19.5, 0.6, 1.9, 2]);
A.calificar(p, () => 25, t0); assert.strictEqual(A.leer().length, 0, 'no se califica antes del partido');
F.props[0].alt[19.5] = 0.55; p = A.capturar(F, t0 + 36e5); assert.strictEqual(p[0].modelo, 0.55, 'se queda con la última foto'); A.calificar(p, () => null, t0);
const luego = { ...F, dia: '2026-12-24', partidos: [], props: [] }; p = A.capturar(luego, t0 + 864e5); assert.strictEqual(p.length, 1, 'sigue pendiente al salir de la jornada');
A.calificar(p, () => 25, t0 + 864e5); assert.strictEqual(A.leer()[0].valor, 25); p = A.capturar(luego, t0 + 9e7); assert.strictEqual(p.length, 0, 'no se repite');
const m = A.medir([...Array(100)].map((_, i) => ({ dia: 'a', partido: 'g', L: 1.5, modelo: 0.7, mercado: 0.5, valor: i < 70 ? 2 : 1 }))); assert(m.modelo < m.mercado && m.mejorPeso === 1);
console.log('Seguimiento: pruebas pasadas');
