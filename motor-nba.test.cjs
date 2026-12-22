// Pruebas del motor. Ejecutar: node motor-nba.test.cjs   (datos inventados)
'use strict';
const assert = require('node:assert');
const M = require('./motor-nba.cjs');
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = media(a); return Math.sqrt(media(a.map((x) => (x - m) ** 2))); };
const corr = (a, b) => { const x = media(a), y = media(b); return media(a.map((v, i) => (v - x) * (b[i] - y))) / (sd(a) * sd(b)); };
const cerca = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const liga = { a2: 0.21, a3: 0.155, fta: 0.094, ftp: 0.78, reb: 0.183, ast: 0.11, stl: 0.034, blk: 0.02, tov: 0.056, p2: 0.545, p3: 0.36 };
const r = M.crearRng(7);
const juegos = Array.from({ length: 28 }, () => {
  const min = Math.round(34 + 4 * r.normal());
  const tpa = r.conteo(0.2 * min, 18), a2 = r.conteo(0.32 * min, 25);
  const tpm = r.binomial(tpa, 0.37);
  return { min, tpa, tpm, fga: a2 + tpa, fgm: r.binomial(a2, 0.54) + tpm, ...(() => { const fta = r.conteo(0.16 * min, 5); return { fta, ftm: r.binomial(fta, 0.82) }; })(),
    reb: r.conteo(0.2 * min, 12), ast: r.conteo(0.16 * min, 12), stl: 1, blk: 0, tov: 3 };
});

// 1. Generadores
const c = Array.from({ length: 40000 }, () => r.conteo(6, 12));
cerca(media(c), 6, 0.08, 'media conteo'); cerca(sd(c) ** 2, 6 + 36 / 12, 0.3, 'varianza conteo');

// 2. Jugador
const perfil = M.perfilJugador(juegos, liga);
const s = M.simularJugador(perfil, {}, 11);
const t = perfil.tasas;
cerca(media(s.pts), perfil.min * (2 * t.a2 * perfil.p2 + 3 * t.a3 * perfil.p3 + t.fta * perfil.ftp), 0.4, 'media de puntos');
cerca(media(s.pra), media(s.pts) + media(s.reb) + media(s.ast), 1e-6, 'PRA suma');
assert(corr(s.pts, s.reb) > 0.02, 'puntos y rebotes deben correlacionar');
assert.deepStrictEqual(M.simularJugador(perfil, {}, 11).pts, s.pts, 'misma semilla, mismo resultado');
assert(media(M.simularJugador(perfil, { ritmo: 1.05 }, 11).pts) > media(s.pts), 'más ritmo, más puntos');
assert.strictEqual(M.perfilJugador(juegos.slice(0, 4), liga), null, 'muestra corta no se proyecta');

// 3. Probabilidades y valor
const p = M.probabilidades([1, 2, 2, 3], 2);
assert.deepStrictEqual(p, { over: 0.25, push: 0.5, under: 0.25 });
const justo = M.evaluar([1, 3], 2, 1.91, 1.91);
cerca(justo.over.ev, 0.5 * 1.91 - 1, 1e-9, 'sin ventaja, el EV es negativo por el margen');
cerca(justo.mercadoOver, 0.5, 1e-9, 'margen eliminado');

// 4. Partido
const g = M.simularPartido({ local: { ataque: 117, defensa: 112 }, visita: { ataque: 114, defensa: 115 }, ligaRating: 114.5, ritmo: 100 }, 5);
cerca(media(g.margen), 8, 0.6, 'margen'); cerca(media(g.total), 229, 0.8, 'total');
cerca(sd(g.margen), 14.7, 0.6, 'sd margen'); cerca(sd(g.total), 19, 0.6, 'sd total');
assert(!g.margen.includes(0), 'no hay empates');

const rt = M.ratingsEquipos(Array.from({ length: 40 }, (_, i) => ({ fecha: i, local: 'A', visita: 'B', ptsLocal: 120, ptsVisita: 108, posesiones: 100 })), { ligaRating: 114, ligaRitmo: 100 });
assert(rt.A.ataque - rt.A.defensa > rt.B.ataque - rt.B.defensa, 'el mejor equipo tiene mejor rating');

// 5. Mercados de tiro y enfrentamiento posesión por posesión
for (let i = 0; i < 500; i++) {
  assert(s.fgm[i] <= s.fga[i] && s.ftm[i] <= s.fta[i] && s.fga[i] === s.t2a[i] + s.tpa[i] && s.sb[i] === s.stl[i] + s.blk[i]);
}
const E = require('./simulador-partido.cjs');
const caja = { fga: 88, fgm: 41, tpa: 36, tpm: 13, fta: 24, ftm: 19, oreb: 11, tov: 14 };
const mejor = { ...caja, fgm: 45, tpm: 15 };
const previos = Array.from({ length: 30 }, (_, i) => ({ fecha: i, local: { id: i % 2 ? 'A' : 'B', caja: i % 2 ? mejor : caja }, visita: { id: i % 2 ? 'B' : 'A', caja: i % 2 ? caja : mejor } }));
const lg = E.promedioLiga(previos), pe = E.perfilesEquipos(previos, lg);
const x = E.simularEnfrentamiento(pe.A, pe.B, lg, { semilla: 3 }), y = E.resumen(x);
assert(y.etapas.final.ganaLocal > 0.65, 'el equipo mejor debe ser favorito');
assert(!x.final.margen.includes(0), 'no hay empates al final');
assert(x.final.local.every((v, i) => v >= x.t1.local[i] && x.t1.local[i] >= x.c1.local[i]), 'las etapas se acumulan');
cerca(y.margenes.reduce((q, m) => q + m.prob, 0), 1, 1e-9, 'márgenes suman 100%');
const hc = E.handicapLocal(x.final, -5.5);
cerca(hc.over, x.final.margen.filter((m) => m >= 6).length / x.n, 1e-12, 'hándicap -5.5');

console.log('Todas las pruebas pasaron');
