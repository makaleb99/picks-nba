// Contexto del partido para cada jugador: compañeros ausentes y rival. Lo usan el generador (require) y la app (window.Contexto).
// Coeficientes ajustados con 2025-26 y comprobados con 2026-27. Descanso y localía se probaron y no mejoraron, por eso no están.
(function (raiz) {
  'use strict';
  const EST = ['a2', 'a3', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov'], VEC = ['min', 'pts', ...EST];
  const COEF_MIN = [-0.238, 1.875, -2.339]; // constante, minutos libres, minutos libres según el tamaño del rol
  // constante, minutos libres, puntos libres, lo mismo del ausente, lo que permite el rival, lo que permite a esa posición
  const COEF = {a2: [-0.025, -0.13, 0.103, 0.064, 0.593, 0.175], a3: [0.017, -0.051, -0.003, 0.074, 0.372, 0.139], fta: [-0.025, -0.054, 0.007, 0.128, 0.486, 0.112], reb: [-0.058, -0.07, 0.005, 0.064, 0.511, 0.053], ast: [0.016, -0.122, 0.004, 0.153, 0.642, 0.084], stl: [-0.003, 0.001, 0.022, -0.007, 0.57, -0.03], blk: [-0.07, -0.064, 0.024, 0.045, 0.433, 0.165], tov: [-0.016, -0.156, 0.107, 0.072, 0.696, 0.064]};
  const LIM = {min: 70, pts: 39.32, a2: 18.72, a3: 12.43, fta: 9.43, reb: 14.5, ast: 9.58, stl: 2.71, blk: 1.92, tov: 4.91}, ESC = {a2: 10, a3: 7, fta: 5, reb: 8, ast: 6, stl: 2, blk: 1, tov: 3};
  const PESO_RIVAL = 0.5; // el efecto del rival se usa a la mitad: así predijo mejor en la temporada nueva
  // Probabilidad de que un jugador falte según cuántos juegos seguidos lleva sin jugar: 0, 1, 2, 3, 4 a 6, 7 o más
  const P_FUERA = [0.09, 0.47, 0.66, 0.76, 0.86, 0.87], pFuera = (r) => P_FUERA[r < 4 ? r : r < 7 ? 4 : 5];
  const corta = (x, m) => Math.max(-m, Math.min(m, x));

  // vac: producción de compañeros ausentes hoy menos la que ya venía faltando en sus juegos recientes. rival: {liga: {}, pos: {}} en logaritmos
  function ajuste(min, vac, rival) {
    const v = (k) => corta(vac[k] || 0, LIM[k]), m = v('min') / 48;
    const nuevo = Math.max(8, Math.min(41, min + COEF_MIN[0] + COEF_MIN[1] * m + COEF_MIN[2] * m * (min - 28) / 10)), f = {};
    for (const k of EST) {
      const b = COEF[k];
      f[k] = Math.exp(b[0] + b[1] * m + b[2] * v('pts') / 20 + b[3] * v(k) / ESC[k] + PESO_RIVAL * (b[4] * (rival.liga[k] || 0) + b[5] * (rival.pos[k] || 0)));
    }
    return { min: nuevo, f };
  }
  // rotacion: [{id, p, v: [min, pts, ...EST]}]; base: {min: x, pts: x, ...}
  function vacante(rotacion, id, base) {
    const o = {}; VEC.forEach((k, i) => { o[k] = rotacion.reduce((s, r) => s + (r.id === id ? 0 : r.p * r.v[i]), 0) - (base[k] || 0); });
    return o;
  }

  // Promedio esperado de un mercado con los minutos y factores dados
  function media(pf, min, f, m) {
    const x = (k) => pf.tasas[k] * min * f[k], h2 = x('a2') * pf.p2, h3 = x('a3') * pf.p3, L = x('fta') * pf.ftp, p = 2 * h2 + 3 * h3 + L;
    const R = { pts: () => p, tpm: () => h3, tpa: () => x('a3'), t2a: () => x('a2'), t2m: () => h2, fga: () => x('a2') + x('a3'), fgm: () => h2 + h3, ftm: () => L,
      pra: () => p + x('reb') + x('ast'), pr: () => p + x('reb'), pa: () => p + x('ast'), ra: () => x('reb') + x('ast'), sb: () => x('stl') + x('blk') };
    return R[m] ? R[m]() : x(m);
  }
  // Cuánto cambia lo esperado frente a un partido normal, en total y por causa. 1.05 = 5% más
  function escenario(pf, vac, riv, m) {
    const nada = { liga: {}, pos: {} }, g = (v, r) => { const a = ajuste(pf.min, v, r); return media(pf, a.min, a.f, m); }, b = g({}, nada);
    return { total: g(vac, riv) / b, bajas: g(vac, nada) / b, rival: g({}, riv) / b };
  }

  // Escenario de un jugador del feed. cambios: {id: 1 juega, 0 no juega}, lo que marcó la persona
  const quien = (F, eq, cambios = {}) => ((F.rotacion || {})[eq] || []).map((r) => (cambios[r.id] == null ? r : { ...r, p: cambios[r.id] ? 0 : 1, fijo: true }));
  function deJugador(F, id, m, cambios) {
    const j = F.jugadores[id]; if (!j || !j.pf) return null;
    return escenario(j.pf, vacante(quien(F, j.eq, cambios), id, j.base), j.riv, m);
  }
  const FAVOR = 1.04, CONTRA = 0.96; // 'a' a favor, 'c' en contra, 'n' normal, según el lado
  const signo = (e, l) => { if (!e) return 'n'; const s = e.total >= FAVOR ? 'a' : e.total <= CONTRA ? 'c' : 'n'; return l === 'u' && s !== 'n' ? (s === 'a' ? 'c' : 'a') : s; };

  /* Bajas en el marcador del equipo. Impacto de un jugador por partido: lo que aporta en la caja menos lo que aportaría un suplente en esos minutos.
     Medido en 1,159 partidos de 2025-26 (0.30 puntos de margen por unidad, ±0.05) y 425 de 2026-27 (0.22). El total de puntos no cambió. */
  const PUNTOS_IMPACTO = 0.27, MAX_BAJAS = 8;
  const impacto = (v) => { const d = Array.isArray(v) ? Object.fromEntries(VEC.map((k, i) => [k, v[i]])) : v; return d.pts + 0.4 * (d.pts - 0.78 * d.fta) / 2.25 - 0.7 * (d.a2 + d.a3) - 0.09 * d.fta + 0.3 * d.reb + d.stl + 0.7 * d.ast + 0.7 * d.blk - d.tov - 0.3 * d.min; };
  // rotacion con probabilidad de faltar; base: impacto que ya venía faltando. Resultado: impacto que falta de más hoy
  const faltaEquipo = (rotacion, base) => rotacion.reduce((s, r) => s + r.p * impacto(r.v), 0) - base;
  // puntos de margen a favor del local
  const margenBajas = (faltaLocal, faltaVisita) => corta(PUNTOS_IMPACTO * (faltaVisita - faltaLocal), MAX_BAJAS);

  // Recorre los partidos en orden y guarda lo que hacía falta saber antes de cada uno
  function crear() {
    const J = new Map(), T = new Map(), eqDe = new Map(), opp = {}, total = {}, cero = () => new Array(VEC.length).fill(0);
    const suma = (a, b, w = 1) => { for (let i = 0; i < a.length; i++) a[i] += w * b[i]; return a; };
    const vec = (r) => VEC.map((k) => r[k]);
    const temporada = (f) => +f.slice(0, 4) + (+f.slice(5, 7) >= 9 ? 1 : 0);
    function rotacion(eq, fecha) {
      const js = (T.get(eq) || []).slice(-10).filter((x) => temporada(x.fecha) === temporada(fecha)).reverse(), ids = new Set(js.flatMap((x) => [...x.ids])), out = [];
      for (const id of ids) {
        if (eqDe.get(id) !== eq) continue;
        const h = J.get(id).slice(0, 15); if (h.length < 5) continue;
        const v = cero(); h.forEach((x) => suma(v, x.v, 1 / h.length)); if (v[0] < 15) continue;
        let racha = js.findIndex((x) => x.ids.has(id)); if (racha < 0) racha = js.length;
        out.push({ id, racha, p: pFuera(racha), v });
      }
      return out;
    }
    function base(id) {
      const h = J.get(id).slice(0, 60), o = {};
      VEC.forEach((k, i) => { let s = 0, q = 0; h.forEach((x, n) => { const w = 0.5 ** (n / (i ? 20 : 5)); q += w; s += w * x.vac[i]; }); o[k] = s / q; });
      return o;
    }
    // Lo que ya venía faltando en los juegos con que se midió al equipo, con el mismo peso que usa el simulador de partidos
    function baseEquipo(eq, vidaMedia = 25) {
      const h = (T.get(eq) || []).slice(-82).reverse(), o = {};
      VEC.forEach((k, i) => { let q = 0, a = 0; h.forEach((x, n) => { const w = 0.5 ** (n / vidaMedia); q += w; a += w * x.vac[i]; }); o[k] = q ? a / q : 0; });
      return o;
    }
    function rival(eq, pos) {
      const O = opp[eq] || {}, tot = cero(); Object.values(total).forEach((x) => suma(tot, x));
      const junta = (ps) => { const s = cero(); for (const p of ps) (O[p] || []).slice(-40).forEach((x) => suma(s, x)); return s; };
      const P = junta([pos]), A = junta(['G', 'F', 'C']), out = { liga: {}, pos: {} }, tp = total[pos];
      VEC.forEach((k, i) => { if (i < 2) return;
        const a = tot[i] / tot[0], b = tp[i] / tp[0];
        out.liga[k] = Math.log((A[i] + 1500 * a) / (A[0] + 1500) / a); out.pos[k] = Math.log((P[i] + 400 * b) / (P[0] + 400) / b); });
      return out;
    }
    // filas de UN día: {id, gid, fecha, eq, rival, pos, min, pts, a2, ...}
    function dia(filas) {
      const g = new Map(); for (const r of filas) { const k = r.gid + r.eq; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
      const nuevos = [];
      for (const fs of g.values()) {
        const ids = new Set(fs.map((r) => r.id)), vac = cero();
        for (const r of rotacion(fs[0].eq, fs[0].fecha)) if (!ids.has(r.id)) suma(vac, r.v);
        nuevos.push([fs, ids, vac]);
      }
      for (const [fs, ids, vac] of nuevos) {
        const eq = fs[0].eq; if (!T.has(eq)) T.set(eq, []); T.get(eq).push({ fecha: fs[0].fecha, ids, vac });
        for (const r of fs) {
          const v = vec(r); if (!J.has(r.id)) J.set(r.id, []); J.get(r.id).unshift({ v, vac }); eqDe.set(r.id, eq);
          ((opp[r.rival] ??= {})[r.pos] ??= []).push(v); suma((total[r.pos] ??= cero()), v);
        }
      }
    }
    return { dia, rotacion, base, baseEquipo, rival };
  }
  const posicion = (p) => { const x = String(p || 'F').slice(-1); return 'GFC'.includes(x) ? x : 'F'; };
  const C = { EST, VEC, ajuste, vacante, media, escenario, impacto, faltaEquipo, margenBajas, quien, deJugador, signo, crear, posicion, pFuera };
  if (typeof module !== 'undefined') module.exports = C; else raiz.Contexto = C;
})(typeof window !== 'undefined' ? window : globalThis);
