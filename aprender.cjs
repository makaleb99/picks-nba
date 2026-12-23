// Seguimiento de TODAS las líneas de jugador con precio de mercado firme, no solo de los picks: así se mide el modelo mucho más rápido.
// Pendientes en .cache-cuotas/lineas.json; ya calificadas en historial/lineas/AAAA-MM.csv. Una línea por jugador y mercado, la más pareja.
'use strict';
const fs = require('node:fs'), path = require('node:path'), C = require('./web/contexto.js');
const DIR = process.env.DIR_SEGUIMIENTO || path.join(__dirname, 'historial', 'lineas'), PEND = process.env.PEND_SEGUIMIENTO || path.join(__dirname, '.cache-cuotas', 'lineas.json');
const COLS = ['dia', 'partido', 'k', 'L', 'modelo', 'mercado', 'cuotaMas', 'cuotaMenos', 'escenario', 'valor'];
const leer = () => { const o = []; try { for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.csv')).sort()) for (const l of fs.readFileSync(path.join(DIR, f), 'utf8').trim().split('\n').slice(1)) { const v = l.split(','); o.push(Object.fromEntries(COLS.map((c, i) => [c, i < 3 ? v[i] : v[i] === '' ? null : +v[i]]))); } } catch { /* todavía no hay */ } return o; };
const id = (c) => c.partido + '|' + c.k, r4 = (x) => +x.toFixed(4);

// Guarda la última foto de cada línea antes de que empiece su partido
function capturar(F, ahora) {
  let P = []; try { P = JSON.parse(fs.readFileSync(PEND, 'utf8')); } catch { /* primera vez */ }
  const listas = new Set(leer().map(id)), M = new Map(P.filter((c) => !listas.has(id(c))).map((c) => [id(c), c]));
  const abiertos = new Map(F.partidos.filter((g) => +new Date(g.hora) > ahora).map((g) => [g.id, g]));
  for (const [k, c] of M) if (abiertos.has(c.partido)) M.delete(k);
  for (const p of F.props) {
    const j = F.jugadores[p.id], g = abiertos.get(j.partido); if (!g || j.fuera) continue;
    const k = `j-${p.id}-${p.m}`, f = (F.cq[k] || []).filter((x) => x[5] && p.alt[x[0]] != null).sort((a, b) => Math.abs(a[3] - 0.5) - Math.abs(b[3] - 0.5))[0]; if (!f) continue;
    const mejor = (i) => Math.max(0, ...Object.values(f[6]).map((z) => z[i] || 0)) || null, e = C.deJugador(F, p.id, p.m);
    const c = { dia: F.dia, partido: g.id, ini: g.hora, k, m: p.m, L: f[0], modelo: p.alt[f[0]], mercado: r4(f[3]), cuotaMas: mejor(0), cuotaMenos: mejor(1), escenario: e ? +e.total.toFixed(3) : null };
    M.set(id(c), c);
  }
  return [...M.values()];
}
// Pasa a los CSV las que ya tienen dato oficial. Siguen en pendientes hasta verlas en el repositorio, por si falla el guardado
function calificar(P, valor, ahora) {
  const nuevas = {}, quedan = [];
  for (const c of P) {
    const v = +new Date(c.ini) > ahora ? null : valor(c);
    if (typeof v === 'number') (nuevas[c.dia.slice(0, 7)] ??= []).push(COLS.map((x) => (x === 'valor' ? v : c[x] ?? '')).join(','));
    if (v !== 'fuera' && ahora - new Date(c.ini) < 7 * 864e5) quedan.push(c);
  }
  fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(path.dirname(PEND), { recursive: true });
  for (const [mes, f] of Object.entries(nuevas)) { const a = path.join(DIR, mes + '.csv'); if (!fs.existsSync(a)) fs.writeFileSync(a, COLS.join(',') + '\n'); fs.appendFileSync(a, f.join('\n') + '\n'); }
  fs.writeFileSync(PEND, JSON.stringify(quedan));
}
const seguro = (p) => Math.min(0.99, Math.max(0.01, p)), perdida = (p, y) => -Math.log(y ? seguro(p) : 1 - seguro(p));
// Compara modelo, mercado y la mezcla. Menor pérdida = predice mejor
function medir(R) {
  const f = R.filter((x) => x.valor !== x.L).map((x) => [x.modelo, x.mercado, x.valor > x.L ? 1 : 0, x.partido]), n = f.length; if (!n) return null;
  const pr = (g) => f.reduce((s, x) => s + g(x), 0) / n, pesos = Array.from({ length: 21 }, (_, i) => i / 20).map((w) => [w, pr(([a, b, y]) => perdida(w * a + (1 - w) * b, y))]), mejor = pesos.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { n, dias: new Set(R.map((x) => x.dia)).size, partidos: new Set(f.map((x) => x[3])).size, modelo: r4(pr(([a, , y]) => perdida(a, y))), mercado: r4(pr(([, b, y]) => perdida(b, y))), mezcla35: r4(pesos[7][1]), mejorPeso: mejor[0], dice: r4(pr((x) => x[0])), diceMercado: r4(pr((x) => x[1])), ocurre: r4(pr((x) => x[2])) };
}
function resumen() {
  const R = leer(), t = medir(R); if (!t) return 'Seguimiento: sin líneas calificadas todavía';
  return `Seguimiento: ${t.n} líneas de ${t.dias} días. Pérdida modelo ${t.modelo}, mercado ${t.mercado}, mezcla ${t.mezcla35}; mejor peso del modelo ${t.mejorPeso}. "Más de": modelo ${t.dice}, mercado ${t.diceMercado}, ocurrió ${t.ocurre}`;
}
if (require.main === module) { // node aprender.cjs: informe para la revisión semanal
  const R = leer(), por = {}; console.log(resumen()); for (const x of R) (por[x.k.split('-')[2]] ??= []).push(x);
  for (const m in por) console.log(m, JSON.stringify(medir(por[m])));
  for (const [a, b] of [[0, 0.35], [0.35, 0.45], [0.45, 0.55], [0.55, 0.65], [0.65, 1.01]]) { const q = R.filter((x) => x.modelo >= a && x.modelo < b); if (q.length) console.log(`modelo ${a}-${b}`, JSON.stringify(medir(q))); }
}
module.exports = { capturar, calificar, medir, leer, resumen };
