// Simulador de enfrentamientos NBA, posesión por posesión. Necesita motor-nba.cjs.
// Da marcador final, 1er cuarto (1C) y 1er tiempo (1T): totales, puntos por equipo y hándicap.
'use strict';
const { crearRng, probabilidades, percentil } = require('./motor-nba.cjs');

// Ajustado con 2025-26 y comprobado con 2026-27.
const CONFIG_PARTIDO = {
  simulaciones: 5000,
  vidaMedia: 25,       // juegos: peso de lo reciente
  prior: 6,            // juegos "promedio" que se suman a cada equipo
  sdPartido: 0.02,     // noche de buen o mal tiro, compartida por ambos equipos
  sdRitmo: 4,          // variación de posesiones
  elastico: 0.0015,    // quien va ganando rinde algo menos por cada punto de ventaja
  localia: 0.012,      // mejora relativa de tiro del local (y empeora la visita)
  cuartos: [1.017, 1, 1.01, 0.95], // anotación relativa de cada cuarto
};
const TASAS = ['perdidas', 'libres', 'triples', 'p2', 'p3', 'ftp', 'rebOf'];

// caja: {fga, fgm, tpa, tpm, fta, ftm, oreb, tov} de un equipo en un partido
function tasasDeCaja(c) {
  const jugadas = c.fga + 0.44 * c.fta + c.tov;
  return {
    perdidas: c.tov / jugadas,            // jugadas que terminan en pérdida
    libres: 0.44 * c.fta / jugadas,       // jugadas que terminan en tiros libres
    triples: c.tpa / c.fga,               // proporción de tiros que son triples
    p2: (c.fgm - c.tpm) / (c.fga - c.tpa), p3: c.tpm / c.tpa,
    ftp: c.fta ? c.ftm / c.fta : 0.78, rebOf: c.oreb / (c.fga - c.fgm),
    posesiones: jugadas - c.oreb,
  };
}

// Promedio de liga a partir de todas las cajas anteriores
function promedioLiga(partidos) {
  const s = {}; let n = 0;
  for (const p of partidos) for (const l of ['local', 'visita']) {
    const t = tasasDeCaja(p[l].caja); n++;
    for (const k in t) s[k] = (s[k] || 0) + t[k];
  }
  for (const k in s) s[k] /= n;
  return s;
}

// partidos: ANTERIORES al que se simula, ordenados por fecha: {fecha, local:{id,caja}, visita:{id,caja}}
// Devuelve por equipo lo que hace (ataque) y lo que permite (defensa), corregido por rival.
function perfilesEquipos(partidos, liga, cfg = CONFIG_PARTIDO) {
  const hist = new Map(), claves = [...TASAS, 'posesiones'];
  const de = (id) => {
    const h = hist.get(id) || [], o = { at: {}, de: {}, juegos: h.length };
    let q = cfg.prior; const d = h.length, desde = Math.max(0, d - 82);
    for (const k of claves) { o.at[k] = 0; o.de[k] = 0; }
    for (let i = desde; i < d; i++) {
      const w = 0.5 ** ((d - 1 - i) / cfg.vidaMedia); q += w;
      for (const k of claves) { o.at[k] += w * h[i].at[k]; o.de[k] += w * h[i].de[k]; }
    }
    for (const k of claves) { o.at[k] /= q; o.de[k] /= q; }
    return o;
  };
  let pend = [], fecha = null;
  const cerrar = () => { for (const [id, x] of pend) { if (!hist.has(id)) hist.set(id, []); hist.get(id).push(x); } pend = []; };
  for (const p of partidos) {
    if (p.fecha !== fecha) { cerrar(); fecha = p.fecha; }
    const tL = tasasDeCaja(p.local.caja), tV = tasasDeCaja(p.visita.caja), L = de(p.local.id), V = de(p.visita.id);
    const xL = { at: {}, de: {} }, xV = { at: {}, de: {} };
    for (const k of claves) {
      const a = tL[k] - liga[k], b = tV[k] - liga[k];
      xL.at[k] = a - V.de[k]; xV.de[k] = a - L.at[k];
      xV.at[k] = b - L.de[k]; xL.de[k] = b - V.at[k];
    }
    pend.push([p.local.id, xL], [p.visita.id, xV]);
  }
  cerrar();
  const out = {}; for (const id of hist.keys()) out[id] = de(id);
  return out;
}

// bajas: puntos de margen a favor del local por quienes faltan (Contexto.margenBajas). 1% de acierto para uno y en contra del otro mueve 1.4 puntos.
// ajuste opcional: {local: 0.98, visita: 1} multiplica el acierto de tiro (bajas, cansancio)
function simularEnfrentamiento(local, visita, liga, { ajuste = {}, bajas = 0, simulaciones, semilla = 1 } = {}, cfg = CONFIG_PARTIDO) {
  const n = simulaciones || cfg.simulaciones, r = crearRng(semilla), u = r.u;
  const lim = (x, a, b) => Math.min(b, Math.max(a, x));
  const armar = (o, d, f) => {
    const t = {}; for (const k of TASAS) t[k] = liga[k] + o.at[k] + (k === 'ftp' ? 0 : d.de[k]);
    t.p2 = lim(t.p2 * f, 0.3, 0.75); t.p3 = lim(t.p3 * f, 0.2, 0.55);
    t.perdidas = lim(t.perdidas, 0.05, 0.25); t.libres = lim(t.libres, 0.03, 0.2);
    t.triples = lim(t.triples, 0.2, 0.7); t.rebOf = lim(t.rebOf, 0.1, 0.45);
    return t;
  };
  const T = [armar(local, visita, (1 + cfg.localia) * (ajuste.local ?? 1) * (1 + bajas / 140)), armar(visita, local, (1 - cfg.localia) * (ajuste.visita ?? 1) * (1 - bajas / 140))];
  const pos = liga.posesiones + (local.at.posesiones + local.de.posesiones + visita.at.posesiones + visita.de.posesiones) / 2;
  const nuevo = () => ({ local: new Array(n), visita: new Array(n) });
  const S = { c1: nuevo(), t1: nuevo(), final: nuevo() }; let prorrogas = 0;
  const posesion = (t, g) => {
    for (;;) {
      const x = u();
      if (x < t.perdidas) return 0;
      if (x < t.perdidas + t.libres) { // 2.27 libres por viaje: incluye canasta y falta
        let p = 0; const m = u() < 0.27 ? 3 : 2;
        for (let i = 0; i < m; i++) if (u() < t.ftp) p++;
        return p;
      }
      const tres = u() < t.triples;
      if (u() < (tres ? t.p3 : t.p2) * g) return tres ? 3 : 2;
      if (u() >= t.rebOf) return 0; // sin rebote ofensivo termina la posesión
    }
  };
  for (let i = 0; i < n; i++) {
    const g = 1 + cfg.sdPartido * r.normal(), N = pos + cfg.sdRitmo * r.normal(); let a = 0, b = 0;
    const tramo = (cant, f) => {
      const k = Math.floor(cant) + (u() < cant % 1 ? 1 : 0);
      for (let j = 0; j < k; j++) {
        a += posesion(T[0], lim(g * f - cfg.elastico * (a - b), 0.6, 1.4));
        b += posesion(T[1], lim(g * f - cfg.elastico * (b - a), 0.6, 1.4));
      }
    };
    for (let q = 0; q < 4; q++) {
      tramo(N / 4, cfg.cuartos[q]);
      if (q === 0) { S.c1.local[i] = a; S.c1.visita[i] = b; }
      if (q === 1) { S.t1.local[i] = a; S.t1.visita[i] = b; }
    }
    if (a === b) prorrogas++;
    while (a === b) tramo(N * 5 / 48, 1);
    S.final.local[i] = a; S.final.visita[i] = b;
  }
  for (const k in S) {
    S[k].margen = S[k].local.map((x, i) => x - S[k].visita[i]);
    S[k].total = S[k].local.map((x, i) => x + S[k].visita[i]);
  }
  return { n, prorroga: prorrogas / n, ...S };
}

const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// Resumen para la pantalla de enfrentamiento
function resumen(sim) {
  const et = {};
  for (const k of ['c1', 't1', 'final']) {
    const s = sim[k];
    et[k] = {
      local: media(s.local), visita: media(s.visita), total: media(s.total), margen: media(s.margen),
      ganaLocal: probabilidades(s.margen, 0).over, empate: probabilidades(s.margen, 0).push,
      rangoTotal: [percentil(s.total, 0.1), percentil(s.total, 0.9)], rangoMargen: [percentil(s.margen, 0.1), percentil(s.margen, 0.9)],
    };
  }
  const cuenta = (f) => {
    const m = new Map(); for (let i = 0; i < sim.n; i++) { const c = f(sim.final.local[i], sim.final.visita[i]); m.set(c, (m.get(c) || 0) + 1); }
    return [...m].sort((x, y) => y[1] - x[1]).map(([clave, v]) => ({ clave, prob: v / sim.n }));
  };
  const b = (x) => { const i = Math.floor(x / 10) * 10; return `${i}-${i + 9}`; };
  const banda = (d) => { const m = Math.abs(d), t = m <= 5 ? '1-5' : m <= 10 ? '6-10' : m <= 15 ? '11-15' : m <= 20 ? '16-20' : '21+'; return `${d > 0 ? 'Local' : 'Visita'} por ${t}`; };
  return { etapas: et, prorroga: sim.prorroga, marcadores: cuenta((x, y) => `${x}-${y}`).slice(0, 10), zonas: cuenta((x, y) => `${b(x)} / ${b(y)}`).slice(0, 6), margenes: cuenta((x, y) => banda(x - y)) };
}

// Hándicap: linea -5.5 al local significa que debe ganar por 6 o más
const handicapLocal = (etapa, linea) => probabilidades(etapa.margen, -linea);

// Probabilidad de superar cada línea en .5
function tabla(a) { const t = {}, n = a.length; for (let x = -45.5; x < 290; x++) { let c = 0; for (const v of a) if (v > x) c++; const p = c / n; if (p < 0.06) break; if (p < 0.94) t[x] = +p.toFixed(3); } return t; }
// Todo lo que la app muestra de un partido. Lo usan el generador y el teléfono con la misma semilla
function proyectar(local, visita, liga, semilla, bajas = 0) {
  const sim = simularEnfrentamiento(local, visita, liga, { simulaciones: 5000, semilla, bajas }), alt = {}, m = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  for (const e of ['c1', 't1', 'final']) alt[e] = { hcpL: tabla(sim[e].margen), hcpV: tabla(sim[e].margen.map((x) => -x)), total: tabla(sim[e].total), eqL: tabla(sim[e].local), eqV: tabla(sim[e].visita) };
  return { pl: Math.round(m(sim.final.local)), pv: Math.round(m(sim.final.visita)), ganaLocal: +probabilidades(sim.final.margen, 0).over.toFixed(3), alt, bj: +bajas.toFixed(1) };
}

module.exports = { tabla, proyectar, CONFIG_PARTIDO, tasasDeCaja, promedioLiga, perfilesEquipos, simularEnfrentamiento, resumen, handicapLocal };
