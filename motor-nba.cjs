// Motor de simulación NBA. Sin dependencias. Node 18+.
// CONFIG se ajustó con la temporada 2025-26 y se comprobó con 2026-27 (hasta el 20-dic-2026).
'use strict';

const CONFIG = {
  simulaciones: 10000,
  vidaMedia: 5,           // juegos, para los MINUTOS: un partido de hace tantos juegos pesa la mitad
  vidaMediaTasas: 20,     // juegos, para la PRODUCCION por minuto: el talento cambia más lento
  minutosPrior: 50,       // fuerza con que la tasa se acerca al promedio de la liga
  cvRitmo: 0.05,          // variación del ritmo del partido, compartida por todos
  forma: { reb: 12, ast: 12, stl: 8, blk: 6, tov: 10, a2: 25, a3: 18, fta: 5 }, // menor = más variable
  sdEquipo: 12,           // desviación de los puntos de un equipo
  corrEquipos: 0.25,      // correlación entre los puntos de ambos equipos
  pesoModelo: 0.35,       // cuánto se confía en el modelo frente al mercado
  minJuegos: 10,
  vidaMediaEquipo: 20,    // juegos, para los ratings de equipo
  priorEquipo: 5,         // juegos "promedio" que se suman a cada equipo
};

// Números aleatorios con semilla: el mismo partido da siempre el mismo resultado.
function crearRng(semilla) {
  let a = semilla >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const gamma = (k) => { // Marsaglia-Tsang; k >= 1
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      const x = normal(), v = (1 + c * x) ** 3;
      if (v > 0 && Math.log(1 - u()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
    }
  };
  const poisson = (m) => {
    const L = Math.exp(-m); let k = 0, p = 1;
    do { k++; p *= u(); } while (p > L);
    return k - 1;
  };
  const binomial = (n, p) => { let s = 0; for (let i = 0; i < n; i++) if (u() < p) s++; return s; };
  // Conteo con más dispersión que Poisson (binomial negativa)
  const conteo = (media, forma) => (media <= 0 ? 0 : poisson(media * gamma(forma) / forma));
  return { u, normal, binomial, conteo };
}

const peso = (i, vidaMedia) => 0.5 ** (i / vidaMedia); // i = 0 es el juego más reciente

function mediaYsd(valores, vidaMedia) {
  let sw = 0, s = 0;
  valores.forEach((v, i) => { const w = peso(i, vidaMedia); sw += w; s += w * v; });
  const media = s / sw;
  let q = 0;
  valores.forEach((v, i) => { q += peso(i, vidaMedia) * (v - media) ** 2; });
  return { media, sd: Math.sqrt(q / sw) };
}

// juegos: del más reciente al más antiguo, solo ANTERIORES al partido a proyectar.
// Cada juego: {min, fga, fgm, tpa, tpm, fta, ftm, reb, ast, stl, blk, tov}
// liga: tasas por minuto {a2, a3, fta, reb, ast, stl, blk, tov} y {p2, p3, ftp} (idealmente por posición)
function perfilJugador(juegos, liga, cfg = CONFIG) {
  const validos = juegos.filter((j) => j.min > 0);
  if (validos.length < cfg.minJuegos) return null; // muestra insuficiente: no se proyecta
  const { media, sd } = mediaYsd(validos.map((j) => j.min), cfg.vidaMedia);
  const valor = {
    a2: (j) => j.fga - j.tpa, a3: (j) => j.tpa, fta: (j) => j.fta, reb: (j) => j.reb,
    ast: (j) => j.ast, stl: (j) => j.stl, blk: (j) => j.blk, tov: (j) => j.tov,
  };
  const suma = (f) => validos.reduce((s, j, i) => s + peso(i, cfg.vidaMediaTasas) * f(j), 0);
  const minutos = suma((j) => j.min);
  const tasas = {};
  for (const k of Object.keys(valor)) {
    tasas[k] = (suma(valor[k]) + cfg.minutosPrior * liga[k]) / (minutos + cfg.minutosPrior);
  }
  // Los porcentajes son muy ruidosos: usan todos los juegos y se acercan más a la liga
  const tot = (f) => validos.reduce((s, j) => s + f(j), 0);
  return {
    min: media, sdMin: Math.max(sd, 3), tasas,
    p2: (tot((j) => j.fgm - j.tpm) + 150 * liga.p2) / (tot((j) => j.fga - j.tpa) + 150),
    p3: (tot((j) => j.tpm) + 250 * liga.p3) / (tot((j) => j.tpa) + 250),
    ftp: (tot((j) => j.ftm) + 40 * liga.ftp) / (tot((j) => j.fta) + 40),
  };
}

// Mercados: fga/fgm tiros de campo intentados/hechos; t2a/t2m de 2; tpa/tpm de 3; fta/ftm libres;
// pra PTS+REB+ASI, pr PTS+REB, pa PTS+ASI, ra REB+ASI, sb ROB+BLO
const MERCADOS = ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fga', 'fgm', 't2a', 't2m', 'tpa', 'tpm', 'fta', 'ftm', 'pra', 'pr', 'pa', 'ra', 'sb'];

// Corrige el exceso de confianza por mercado. Ajustado con 2025-26 ya con el contexto (web/contexto.js), comprobado con 2026-27.
// p: probabilidad simulada de "más de" en la línea; pRef: la misma en la línea de referencia
// (promedio de los últimos 10 juegos, hacia abajo, más .5). Sirve para líneas principales y alternas.
const CALIBRACION = {pts: [-0.057, 0.7, 0.946], reb: [0.079, 0.951, 1.083], ast: [-0.047, 0.901, 1.04], stl: [0.016, 0.992, 1.011], blk: [-0.007, 0.94, 0.975], tov: [0.073, 1.064, 1.09], fga: [-0.031, 0.711, 1.103], fgm: [-0.026, 0.789, 1.004], t2a: [-0.049, 0.698, 1.054], t2m: [-0.063, 0.776, 1.017], tpa: [-0.076, 1.11, 1.209], tpm: [-0.087, 1.018, 1.031], fta: [-0.194, 0.593, 0.753], ftm: [-0.207, 0.669, 0.786], pra: [-0.009, 0.71, 0.981], pr: [-0.002, 0.722, 0.982], pa: [-0.035, 0.696, 0.955], ra: [0.04, 0.872, 1.035], sb: [0.032, 1.014, 0.967]};
function calibrar(p, mercado, pRef = p) {
  const [a, b, c] = CALIBRACION[mercado] || [0, 1, 1], L = (x) => { const q = Math.min(0.985, Math.max(0.015, x)); return Math.log(q / (1 - q)); };
  return 1 / (1 + Math.exp(-(a + b * L(pRef) + c * (L(p) - L(pRef)))));
}

// ctx: {ritmo, rival: {a2, a3, fta, reb, ast...}, minProyectados}; 1 = neutral
function simularJugador(perfil, ctx = {}, semilla = 1, cfg = CONFIG) {
  const r = crearRng(semilla), n = cfg.simulaciones, rival = ctx.rival || {};
  const base = ctx.minProyectados ?? perfil.min;
  const out = {};
  for (const k of MERCADOS) out[k] = new Array(n);
  for (let i = 0; i < n; i++) {
    // Minutos y ritmo son compartidos: así puntos, rebotes y asistencias salen correlacionados
    const min = Math.min(48, Math.max(0, base + perfil.sdMin * r.normal()));
    const ritmo = (ctx.ritmo ?? 1) * Math.max(0.7, 1 + cfg.cvRitmo * r.normal());
    const c = (k) => r.conteo(perfil.tasas[k] * min * ritmo * (rival[k] ?? 1), cfg.forma[k]);
    const t2a = c('a2'), t2m = r.binomial(t2a, perfil.p2), tpa = c('a3'), tpm = r.binomial(tpa, perfil.p3);
    const fta = c('fta'), ftm = r.binomial(fta, perfil.ftp);
    const pts = 2 * t2m + 3 * tpm + ftm, reb = c('reb'), ast = c('ast'), stl = c('stl'), blk = c('blk');
    Object.entries({ min, pts, reb, ast, stl, blk, tov: c('tov'),
      fga: t2a + tpa, fgm: t2m + tpm, t2a, t2m, tpa, tpm, fta, ftm,
      pra: pts + reb + ast, pr: pts + reb, pa: pts + ast, ra: reb + ast, sb: stl + blk })
      .forEach(([k, v]) => { out[k][i] = v; });
  }
  return out;
}

// partidos: ANTERIORES al que se proyecta, del más antiguo al más reciente:
//   {fecha, local, visita, ptsLocal, ptsVisita, posesiones}
//   posesiones = promedio de ambos equipos de FGA + 0.44*FTA - OREB + TOV
// Devuelve ataque, defensa y ritmo por equipo, corregidos por la calidad del rival.
function ratingsEquipos(partidos, { ligaRating, ligaRitmo, ventajaLocal = 2 }, cfg = CONFIG) {
  const hist = new Map();
  const de = (id) => {
    const h = (hist.get(id) || []).slice(-82).reverse();
    let q = cfg.priorEquipo; const s = [0, 0, 0];
    h.forEach((x, i) => { const w = peso(i, cfg.vidaMediaEquipo); q += w; x.forEach((v, k) => { s[k] += w * v; }); });
    return s.map((v) => v / q);
  };
  const guardar = (id, x) => { if (!hist.has(id)) hist.set(id, []); hist.get(id).push(x); };
  let pendientes = [], fecha = null;
  const cerrar = () => { pendientes.forEach(([id, x]) => guardar(id, x)); pendientes = []; };
  for (const p of partidos) {
    if (p.fecha !== fecha) { cerrar(); fecha = p.fecha; }
    const L = de(p.local), V = de(p.visita), a = ventajaLocal / 2;
    const oL = 100 * p.ptsLocal / p.posesiones - ligaRating, oV = 100 * p.ptsVisita / p.posesiones - ligaRating;
    const r = p.posesiones - ligaRitmo;
    pendientes.push([p.local, [oL - V[1] - a, oV - V[0] + a, r - V[2]]], [p.visita, [oV - L[1] + a, oL - L[0] - a, r - L[2]]]);
  }
  cerrar();
  const out = {};
  for (const [id, h] of hist) { const [o, d, r] = de(id); out[id] = { ataque: ligaRating + o, defensa: ligaRating + d, ritmo: r, juegos: h.length }; }
  return out; // ritmo del partido = ligaRitmo + local.ritmo + visita.ritmo
}

// local/visita: {ataque, defensa} en puntos por 100 posesiones; ritmo = posesiones esperadas
function simularPartido({ local, visita, ligaRating, ritmo, ventajaLocal = 2 }, semilla = 1, cfg = CONFIG) {
  const r = crearRng(semilla), rho = cfg.corrEquipos;
  const mL = (local.ataque + visita.defensa - ligaRating) * ritmo / 100 + ventajaLocal / 2;
  const mV = (visita.ataque + local.defensa - ligaRating) * ritmo / 100 - ventajaLocal / 2;
  const out = { local: [], visita: [], margen: [], total: [] };
  for (let i = 0; i < cfg.simulaciones; i++) {
    const a = r.normal(), b = rho * a + Math.sqrt(1 - rho * rho) * r.normal();
    let L = Math.round(mL + cfg.sdEquipo * a), V = Math.round(mV + cfg.sdEquipo * b);
    if (L === V) { if (r.u() < 0.5) L += 1; else V += 1; } // no hay empates en la NBA
    out.local.push(L); out.visita.push(V); out.margen.push(L - V); out.total.push(L + V);
  }
  return out;
}

function probabilidades(sim, linea) {
  let o = 0, p = 0;
  for (const v of sim) { if (v > linea) o++; else if (v === linea) p++; }
  const n = sim.length;
  return { over: o / n, push: p / n, under: (n - o - p) / n };
}

// Cuotas decimales. Quita el margen de la casa y mezcla modelo con mercado.
function evaluar(sim, linea, cuotaOver, cuotaUnder, cfg = CONFIG) {
  const m = probabilidades(sim, linea);
  const iO = 1 / cuotaOver, iU = 1 / cuotaUnder;
  const mercadoOver = iO / (iO + iU);
  const modeloOver = m.over / (m.over + m.under); // sin contar empates con la línea
  const final = cfg.pesoModelo * modeloOver + (1 - cfg.pesoModelo) * mercadoOver;
  const lado = (p, cuota) => ({
    prob: p, cuotaJusta: 1 / p,
    ev: (1 - m.push) * (p * cuota - 1), // ganancia esperada por unidad; el push devuelve
  });
  return { modeloOver, mercadoOver, margenCasa: iO + iU - 1, over: lado(final, cuotaOver), under: lado(1 - final, cuotaUnder) };
}

function percentil(sim, q) {
  const s = [...sim].sort((a, b) => a - b);
  return s[Math.floor(q * (s.length - 1))];
}

// Probabilidad calibrada de "más de" en cada línea de un mercado. ref: línea del promedio de los últimos 10
function tablaMercado(sim, mercado, ref) {
  const n = sim.length, c = new Uint32Array(200), out = {}; let o = n; // valores enteros, líneas en .5
  for (const v of sim) c[Math.min(199, v)]++;
  const sobre = []; for (let v = 0; v < 80; v++) { o -= c[v]; sobre[v] = o / n; }
  const r = sobre[ref - 0.5];
  for (let v = 0; v < 80; v++) { const p = calibrar(sobre[v], mercado, r); if (p < 0.06) break; if (p < 0.94) out[v + 0.5] = +p.toFixed(3); }
  return out;
}

module.exports = { tablaMercado, CONFIG, MERCADOS, calibrar, crearRng, perfilJugador, simularJugador, ratingsEquipos, simularPartido, probabilidades, evaluar, percentil };
