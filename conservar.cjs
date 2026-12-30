// Mantiene en la app los partidos de hoy que ya empezaron, con la proyección y las cuotas de antes de empezar.
// Solo cambia lo que se muestra (web/feed.json): el registro de picks del modelo usa los datos sin mezclar.
'use strict';
const DURA = 3 * 36e5; // un partido se da por terminado 3 horas después de su hora
function conservar(nuevo, previos, ahora, hoy) {
  const empezo = (g) => +new Date(g.hora) <= ahora;
  let F = nuevo;
  const ps = previos.filter((p) => p && p.dia === hoy && Array.isArray(p.partidos) && p.jugadores && Array.isArray(p.props));
  if (nuevo.dia !== hoy) { // ya no queda ninguno por empezar: la jornada se queda hasta que termine el último
    const b = ps.find((p) => p.partidos.some((g) => empezo(g) && ahora - new Date(g.hora) < DURA)); if (!b) return nuevo;
    F = { ...b, generado: nuevo.generado };
  }
  F = { ...F, partidos: [...F.partidos], props: [...F.props], jugadores: { ...F.jugadores }, cq: { ...F.cq }, equipos: { ...F.equipos }, rotacion: { ...F.rotacion }, eqs: F.eqs && { ...F.eqs, pf: { ...F.eqs.pf }, base: { ...F.eqs.base } } };
  for (const p of ps) for (const g of p.partidos) {
    if (!empezo(g) || F.partidos.some((x) => x.id === g.id)) continue;
    F.partidos.push(g);
    const ids = new Set(Object.keys(p.jugadores).filter((i) => p.jugadores[i].partido === g.id && !F.jugadores[i]));
    for (const i of ids) F.jugadores[i] = p.jugadores[i];
    F.props.push(...p.props.filter((x) => ids.has(x.id)));
    for (const k in p.cq || {}) { const a = k.split('-'); if (a[0] === 'e' ? a[1] === g.id : ids.has(a[1])) F.cq[k] = p.cq[k]; }
    for (const e of [g.local, g.visita]) {
      if (p.equipos?.[e]) F.equipos[e] = p.equipos[e];
      if (p.rotacion?.[e]) F.rotacion[e] = p.rotacion[e];
      if (F.eqs && p.eqs) for (const c of ['pf', 'base']) if (p.eqs[c]?.[e]) F.eqs[c][e] = p.eqs[c][e];
    }
  }
  F.partidos.sort((a, b) => a.hora.localeCompare(b.hora));
  return F;
}
module.exports = { conservar };
