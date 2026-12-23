// Lo usan el generador (require) y la app (window.Lesiones), que lo consulta de nuevo cada vez que se abre.
// Estado de jugadores según la página pública de lesiones de ESPN. Sin clave. Si falla, la app sigue con su estimación propia.
(function (raiz) {
'use strict';
const URL_ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries';
// {id: [estado 'fuera' | 'duda', fecha estimada de regreso, fecha del reporte]}
function leer(j) {
  const o = {};
  for (const e of j.injuries || []) for (const i of e.injuries || []) {
    const id = ((i.athlete?.links || []).map((l) => /\/id\/(\d+)/.exec(l.href || '')).find(Boolean) || [])[1]; if (!id) continue;
    const s = /^out|suspen/i.test(i.status) ? 'fuera' : /day|question|doubt/i.test(i.status) ? 'duda' : null;
    if (s && (!o[id] || o[id][2] < i.date)) o[id] = [s, i.details?.returnDate || null, i.date || ''];
  }
  return o;
}
async function descargar(veces = 3) {
  for (let n = 0; n < veces; n++) {
    try { const r = await fetch(URL_ESPN, { headers: typeof window === 'undefined' ? { Accept: 'application/json', Origin: 'https://makaleb99.github.io' } : {}, signal: AbortSignal.timeout(20000) }); if (r.ok) { if (typeof window === 'undefined') console.log('ESPN permite consultas desde la app:', r.headers.get('access-control-allow-origin') || 'no lo indica'); const o = leer(await r.json()); if (Object.keys(o).length) return o; } } catch { /* se reintenta */ }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  return null;
}
// p: probabilidad estimada de faltar antes del reporte. Los números por estado son una suposición, no están medidos
function corregir(p, l, dia, conLinea) {
  if (!l) return conLinea ? Math.min(p, 0.05) : Math.min(p, 0.5);
  if (l[0] === 'fuera') return l[1] && l[1] <= dia ? 0.6 : 0.97; // la fecha de regreso ya llegó: puede volver hoy
  return conLinea ? 0.25 : 0.5;
}
const E = { leer, descargar, corregir };
if (typeof module !== 'undefined') module.exports = E; else raiz.Lesiones = E;
})(typeof window !== 'undefined' ? window : globalThis);
