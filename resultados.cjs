// Guarda los picks "Hay valor" antes de cada partido y los califica cuando hay datos oficiales.
// Las reglas de elegir() son las mismas que usa web/index.html: si cambias unas, cambia las otras (resultados.test.cjs las vigila).
'use strict';
const { respaldo, MAX_DIA } = require('./web/reglas.js'), C = require('./web/contexto.js');
const PISO = 1.3, CORTE = 1.5, TOPE = 3, MIN_EV = 0.03;
const med = (a) => { a = a.filter(Boolean).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };

const SUMA = { pra: ['pts', 'reb', 'ast'], pr: ['pts', 'reb'], pa: ['pts', 'ast'], ra: ['reb', 'ast'], sb: ['stl', 'blk'] };
function valorJ(z, m, campos) { const c = (n) => z[4 + campos.indexOf(n)]; return SUMA[m] ? SUMA[m].reduce((s, n) => s + c(n), 0) : m === 't2a' ? c('fga') - c('tpa') : m === 't2m' ? c('fgm') - c('tpm') : c(m); }

// suave: también devuelve candidatos sin ventaja o sin tendencia, para comparar dentro de un partido (nunca se registran)
function elegir(F, suave = false) {
  const w = F.pesoModelo, cand = [];
  const P = new Map(F.props.map((p) => [`j-${p.id}-${p.m}`, p]));
  for (const [k, filas] of Object.entries(F.cq || {})) {
    const a = k.split('-'), jug = a[0] === 'j', m = jug ? a[2] : a[3], et = jug ? 'final' : a[4], un = m === 'hcp' || m === 'gana';
    let alt, g, eq, rival, nombre, js;
    if (jug) {
      const p = P.get(k), j = F.jugadores[a[1]]; if (!p || !j || j.fuera) continue;
      alt = p.alt; g = F.partidos.find((x) => x.id === j.partido); eq = j.eq; rival = j.rival; nombre = j.n; js = (j.j || []).map((z) => ({ f: z[0], v: valorJ(z, m, F.campos) }));
    } else {
      g = F.partidos.find((x) => x.id === a[1]); if (!g || (m === 'gana' && et !== 'final')) continue;
      const L = g.local === a[2], t = g.alt[et]; eq = nombre = a[2]; rival = L ? g.visita : g.local;
      if (m === 'total' || m === 'eq' || et === 'c1') continue; // mercados sin aprobar: nunca son pick
      js = ((F.equipos || {})[a[2]] || []).map((z) => { const n = ['c1', 't1', 'final'].indexOf(et); return { f: z[0], v: z[3][n] - z[4][n] }; });
      alt = m === 'gana' ? { 0: L ? g.ganaLocal : 1 - g.ganaLocal } : L ? t.hcpL : t.hcpV;
    }
    if (!g) continue;
    for (const [L0, ov, un1, just, , firme, otras] of filas) {
      const L = m === 'hcp' ? -L0 : L0;
      let po = alt[L]; if (po == null && alt[L - 0.5] != null && alt[L + 0.5] != null) po = alt[L + 0.5] / (1 - (alt[L - 0.5] - alt[L + 0.5]));
      if (po == null || !firme) continue;
      for (const [l, i, b, mk, pm] of [['o', 0, ov, just, po], ['u', 1, un1, 1 - just, 1 - po]]) {
        if (un && l === 'u') continue;
        const vis = Object.values(otras).map((z) => z[i]).filter(Boolean), q = b || med(vis);
        if (!q || q < PISO || q > TOPE || (!b && vis.length < 2)) continue;
        const f = w * pm + (1 - w) * mk, ev = f * q - 1;
        if (Math.abs(pm - mk) > 0.15 || mk * q > 1.06 || ev < (suave ? -0.01 : MIN_EV)) continue;
        const t = respaldo(js, L, l, F.inicio); if (!t.ok && !suave) continue; // la tendencia tiene que acompañar
        const es = jug ? C.deJugador(F, a[1], m) : null; if (C.signo(es, l) === 'c') continue; // y el escenario no puede ir en contra
        cand.push({ pt: +t.puntos.toFixed(3), h10: t.h10, ...(suave ? { h20: t.h20, n20: t.n20, ht: t.ht, nt: t.nt, ok: t.ok } : {}), es: es ? +es.total.toFixed(3) : null, dia: F.dia, partido: g.id, ini: g.hora, k, nombre, eq, rival, casa: g.local === eq, m, et, L, l, q, fuente: b ? 'Bet365' : 'Otras', j: +mk.toFixed(4), ev: +ev.toFixed(4), p: +f.toFixed(4), tipo: q < CORTE ? 'a' : 'p', grupo: jug ? a[1] : g.id });
      }
    }
  }
  if (suave) return cand;
  const v = new Set();
  return cand.sort((x, y) => y.pt - x.pt || y.ev - x.ev).filter((c) => { const k = c.tipo + c.grupo; return !v.has(k) && v.add(k); });
}

// Reemplaza los picks de los partidos que no han empezado. Desde que empieza un partido, sus picks no cambian.
function registrar(h, F, ahora) {
  const abiertos = new Set(F.partidos.filter((g) => +new Date(g.hora) > ahora && Object.keys(F.cq || {}).some((k) => k.startsWith(`e-${g.id}-`))).map((g) => g.id));
  const fijos = h.filter((c) => c.res || !abiertos.has(c.partido)), quedan = {};
  // Los 15 mejores de la jornada, contando los de partidos que ya empezaron; principales y alternas por separado
  const nuevos = elegir(F).filter((c) => abiertos.has(c.partido)).filter((c) => { const k = c.tipo; quedan[k] ??= MAX_DIA - fijos.filter((z) => z.dia === F.dia && z.tipo === k).length; return quedan[k]-- > 0; }).map(({ grupo, ...c }) => ({ ...c, res: null, v: null }));
  // q0 y j0: cuota y precio justo la primera vez que salió; q y j: los últimos antes del partido. Sirven para medir si el mercado nos da la razón
  const clave = (c) => [c.partido, c.k, c.L, c.l].join('|'), antes = new Map(h.map((c) => [clave(c), c]));
  for (const c of nuevos) { const a = antes.get(clave(c)); c.q0 = a?.q0 ?? c.q; c.j0 = a?.j0 ?? c.j; }
  return [...fijos, ...nuevos];
}

// valor(pick): número real, 'fuera' si el jugador no jugó, o null si aún no hay datos
function calificar(h, valor, ahora) {
  for (const c of h) {
    if ((c.res && !c.prov) || +new Date(c.ini) > ahora) continue; // prov: resultado provisional, se confirma con el dato oficial
    const v = valor(c); if (v != null) delete c.prov; else if (c.prov) continue;
    if (v === 'fuera') { c.res = 'd'; c.v = null; }
    else if (v != null) { c.v = v; c.res = v === c.L ? 'd' : (c.l === 'o' ? v > c.L : v < c.L) ? 'g' : 'p'; }
    else if (ahora - new Date(c.ini) > 7 * 864e5) c.res = 'd'; // aplazado o sin datos en una semana: se devuelve
  }
  return h;
}
// Igual que calificar, pero marca prov para que el dato oficial lo confirme o corrija
function provisional(h, valor) {
  let n = 0;
  for (const c of h) {
    if (c.res && !c.prov) continue;
    const v = valor(c); if (v == null) continue;
    if (v === 'fuera') { c.res = 'd'; c.v = null; } else if (Number.isFinite(v)) { c.v = v; c.res = v === c.L ? 'd' : (c.l === 'o' ? v > c.L : v < c.L) ? 'g' : 'p'; } else continue;
    c.prov = true; n++;
  }
  return n;
}
module.exports = { provisional, elegir, registrar, calificar };
