// Regla de respaldo de tendencia. La usan la app (window.Reglas) y resultados.cjs (require).
// js: juegos del más reciente al más antiguo, {f: fecha, v: valor}
(function (r) {
  function respaldo(js, L, l, inicio) {
    const ok = (g) => (l === 'o' ? g.v > L : g.v < L), c = (a) => [a.filter(ok).length, a.length];
    const [h10, n10] = c(js.slice(0, 10)), [h20, n20] = c(js.slice(0, 20)), [ht, nt] = c(js.filter((g) => g.f >= inicio));
    const t = (h, n) => (n ? h / n : 0), puntos = 0.4 * t(h10, n10) + 0.35 * t(h20, n20) + 0.25 * t(ht, nt);
    // Respaldada: 7 de 10, 60% en los últimos 20 y 55% en la temporada, con 10 juegos o más esta temporada
    return { h10, n10, h20, n20, ht, nt, puntos, ok: n10 === 10 && nt >= 10 && h10 >= 7 && t(h20, n20) >= 0.6 && t(ht, nt) >= 0.55 };
  }
  const R = { respaldo, MAX_DIA: 15 };
  if (typeof module !== 'undefined') module.exports = R; else r.Reglas = R;
})(typeof window !== 'undefined' ? window : globalThis);
