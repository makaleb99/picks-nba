// Muestra los mejores candidatos de cada partido, incluso los que no llegan a ser pick. Solo informa: no registra nada.
'use strict';
const { elegir } = require('./resultados.cjs'), F = require('./web/feed.json');
let edad = {}; try { edad = JSON.parse(require('node:fs').readFileSync('.cache-cuotas/odds.json', 'utf8')); } catch {}
const horas = Object.values(edad), c = elegir(F, true), ab = +new Date();
for (const g of [...F.partidos].sort((a, b) => a.hora.localeCompare(b.hora))) {
  if (+new Date(g.hora) < ab) continue;
  console.log(`PP# ${g.hora.slice(11, 16)} ${g.visita} @ ${g.local}`);
  const v = c.filter((x) => x.partido === g.id).sort((a, b) => (b.ok && b.ev >= 0.03) - (a.ok && a.ev >= 0.03) || b.ok - a.ok || b.ev - a.ev), n = {};
  for (const x of v) { if ((n[x.nombre] = (n[x.nombre] || 0) + 1) > 1 || Object.keys(n).length > 7) continue;
    console.log('PP', x.nombre, x.eq, x.m, x.et, x.l, x.L, 'q', x.q, x.fuente, 'p', x.p, 'j', x.j, 'ev', x.ev, 'h', x.h10, `${x.h20}/${x.n20}`, `${x.ht}/${x.nt}`, 'es', x.es, x.ok ? 'OK' : '-'); }
}
for (const x of horas) console.log('PPt', x.visita, '@', x.local, new Date(x.t).toISOString().slice(11, 16));
