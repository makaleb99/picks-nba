'use strict';
const a = require('node:assert'), R = require('./rastreo.cjs');
const tabla = (headers, rowSet) => ({ resultSets: [{ headers, rowSet }] });
const log = tabla(['PLAYER_ID', 'PLAYER_NAME', 'TEAM_ABBREVIATION', 'GAME_ID', 'GAME_DATE', 'REB', 'AST'], [[1, 'Ana Ríos Jr.', 'UTA', 'g2', '2026-10-24', 3, 4], [1, 'Ana Ríos Jr.', 'UTA', 'g1', '2026-10-22', 5, 2], [1, 'Ana Ríos Jr.', 'UTA', 'g3', '2026-10-26', 1, 9]]);
const P = R.porJugador(log), E = R.nuevo(2027), pases = (gp, t) => tabla(['PLAYER_ID', 'GP', 'POTENTIAL_AST'], [[1, gp, t]]);
a.deepEqual(P[1].map((g) => g.gid), ['g1', 'g2', 'g3']);
a.equal(R.sumaPases(E, pases(1, 6), P), 1); a.deepEqual(R.de(E, '2026-10-22', 'UTAH', 'Ana Rios'), [null, 6]);
a.equal(R.sumaPases(E, pases(3, 30), P), 0); a.deepEqual(R.de(E, '2026-10-26', 'UTAH', 'Ana Ríos'), [null, null]); // dos juegos entre cortes: no se reparte
a.equal(R.sumaPases(E, pases(3, 30), P), 0); // mismo corte otra vez
const caja = (r) => ({ boxScorePlayerTrack: { gameId: 'g1', homeTeam: { players: [{ personId: 1, statistics: { reboundChancesTotal: r } }] }, awayTeam: { players: [] } } });
a.equal(R.sumaJuego(E, caja(3), P), 0); // menos oportunidades que rebotes: dato malo
a.equal(R.sumaJuego(E, caja(9), P), 1); a.deepEqual(R.de(E, '2026-10-22', 'UTAH', 'Ana Ríos'), [9, 6]);
a.deepEqual(R.de(null, 'x', 'y', 'z'), [null, null]);
console.log('Potenciales: pruebas pasadas');
