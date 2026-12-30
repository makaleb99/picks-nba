'use strict';
const as = require('node:assert'), { conservar } = require('./conservar.cjs');
const T = (h) => `2026-12-30T0${h}:00:00.000Z`, hoy = '2026-12-29', en = (h, m = 0) => +new Date(T(h)) + m * 6e4;
const juego = (id, h, l, v) => ({ id, hora: T(h), local: l, visita: v });
const feed = (dia, js) => ({ dia, generado: 'x' + dia, partidos: js, jugadores: Object.fromEntries(js.map((g) => ['p' + g.id, { partido: g.id }])), props: js.map((g) => ({ id: 'p' + g.id, m: 'pts' })), cq: Object.fromEntries(js.flatMap((g) => [[`e-${g.id}-${g.local}-hcp-final`, [1]], [`j-p${g.id}-pts`, [1]]])), equipos: Object.fromEntries(js.flatMap((g) => [[g.local, [1]], [g.visita, [1]]])), rotacion: {}, eqs: { liga: 1, pf: {}, base: {} } });
const A = juego('1', 1, 'AA', 'BB'), B = juego('2', 3, 'CC', 'DD'), prev = feed(hoy, [A, B]);
let n = feed(hoy, [B]); const copia = JSON.stringify(n), r = conservar(n, [prev], en(2), hoy);
as.deepEqual(r.partidos.map((g) => g.id), ['1', '2']); as.ok(r.jugadores.p1 && r.cq['e-1-AA-hcp-final'] && r.cq['j-p1-pts'] && r.equipos.BB); as.equal(r.props.length, 2);
as.equal(JSON.stringify(n), copia); // los datos del modelo no se tocan
as.equal(conservar(n, [r, prev], en(2), hoy).props.length, 2); // sin duplicados
as.equal(conservar(feed(hoy, []), [prev], en(2), hoy).partidos.length, 1); // uno que aún no empieza y salió del calendario no vuelve
const man = feed('2026-12-30', [juego('3', 9, 'AA', 'CC')]);
as.deepEqual(conservar(man, [prev], en(4), hoy).partidos.map((g) => g.id), ['1', '2']); // todos empezaron: sigue hoy
as.equal(conservar(man, [prev], en(6, 1), hoy), man); // terminó el último: pasa a mañana
as.equal(conservar(man, [], en(4), hoy), man); as.equal(conservar(man, [null, { dia: hoy }], en(4), hoy), man);
console.log('conservar: bien');
