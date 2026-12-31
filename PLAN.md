# Plan: app de análisis NBA para iPhone

Instrucciones para Claude Code. Lee este archivo completo antes de cada fase.
Es un proyecto nuevo, sin código anterior. Pregunta a Mario el nombre de la app en la Fase 1.

## Objetivo

App para iPhone, sin costo, que simula partidos de la NBA, muestra tendencias y busca valor en props de jugador y mercados de equipo. Uso personal.

**Dos requisitos centrales de Mario:**
1. **Automático.** Estadísticas, cuotas, proyecciones y picks se actualizan solos. Mario no ejecuta nada ni carga archivos.
2. **La app entrega los picks.** Al abrirla se ve el feed de valor ya ordenado. Buscar jugadores o escribir cuotas es un complemento, nunca el camino principal.

## Lo que ya está hecho

| Archivo | Qué hace |
|---|---|
| `generar-feed.cjs` | Descarga estadísticas y calendario, proyecta la próxima jornada, evalúa las cuotas y escribe `web/feed.json` |
| `web/index.html` | App con Picks, Probables y Partidos. Lee `feed.json` |
| `.github/workflows/actualizar.yml` | Ejecuta todo cada hora, de 7 a. m. a 9 p. m. y publica. Revisa que las versiones de las acciones sigan vigentes |
| `cuotas-oddspapi.cjs` | Descarga cuotas, calcula el precio justo y escribe `cuotas.json` |

Probado con datos ya descargados y con la jornada del 22-dic-2026. La tarea ya corre en GitHub y publica en https://makaleb99.github.io/picks-nba/. La Fase 1 está casi completa: falta que Mario compare 5 box scores con NBA.com.

### Reglas del feed
- Orden por valor esperado, no por racha. Una racha de 9 de 10 suele estar ya descontada en la cuota.
- Mostrar solo los que pasan todos los filtros. Si no hay, decirlo; nunca rellenar.
- Agrupar mercados relacionados del mismo jugador para que no ocupen todo el feed.
- Cada pick: jugador, línea, casa, cuota, valor, probabilidad, barras de 10 juegos, tendencias (últimos juegos, rival, sede) y hora de la cuota.
- Con un solo lado de la cuota se supone un margen de 6%. Con ambos lados se calcula el real: es lo preferible.
- Un pick desaparece si la cuota envejece, la línea se mueve o el jugador queda en duda.
- **Lenguaje sencillo, pedido por Mario.** Cada tarjeta abre con un veredicto de color y texto: "Hay valor" (verde), "Casi, pero no alcanza" (amarillo), "No vale la pena" (gris), "Revisar noticias" o "Falta la cuota". Luego compara "Paga" con "Debe pagar". Nada de "EV" ni porcentajes de valor en la tarjeta; el detalle explica en una frase y en colones por cada ₡1,000.
- **Pantalla de detalle** (jugador y equipo), basada en lo que Mario usa en Props.Cash y LineMate: mercado, línea con − y +, lado, cuota, gráfica de juegos contra la línea, % cumplido en 5, 10, 20, temporada y contra el rival, y filtro de sede. El veredicto siempre va arriba.
- Totales, puntos de equipo y todo el 1C nunca dicen "Hay valor" hasta aprobar la Fase 5: dicen "No te fíes todavía".
- Siguiente mejora: tabla Bet365 / DoradoBet con línea y cuota de cada lado, cuando el conector funcione.
- **Vista de partido, pedida por Mario:** al tocar un partido se ve una sola lista con las mejores líneas de ambos equipos (Ganador, hándicap, total, puntos de equipo; final, 1T y 1C) y otra de Jugadores. No obligar a elegir equipo. Con cuota se ordena por valor; sin cuota, por la línea con cerca de 60% de probabilidad y mejor tendencia, siempre bajo "Busca estas en tu casa".
- **Principales y alternas, pedido por Mario:** Principales pagan 1.50 o más; Alternas, de 1.30 a 1.50. El selector está en Picks, Probables y cada partido. El conector debe traer también las líneas alternas de Bet365 si la fuente las ofrece; `cuotas.json` admite varias líneas por mercado.
- Sin cuota, "Pagaría" es una estimación: 1 / (probabilidad x 1.06). Nunca presentarla como cuota real.
- Con la mezcla 35/65, el mínimo de 3% y el límite de 15 puntos, una alterna de 1.30 a 1.50 no puede salir "Hay valor"; lo máximo es "Casi". No aflojes esas reglas para llenar la lista: revísalas en la Fase 5 con cuotas reales de ambos lados.
- "Hay valor" exige precio de mercado firme, cuota de hasta 3.00, mercado probado (ganador, hándicap 1T y final, jugadores) y valor >= 3% con 35% modelo + 65% precio justo. Un pick por jugador y uno por partido.
- "Revisar noticias" si el modelo difiere 15 puntos del mercado o la cuota supera 6% el precio justo.
- Se revisan miles de cuotas, así que las mejores siempre se verán algo mejores de lo que son. Mide eso en la Fase 5 con el registro que guarda cada ejecución (90 días; expórtalo antes de que venza).
- **Resultados, pedido por Mario:** `resultados.cjs` guarda en `historial/picks.json` los picks "Hay valor" de cada partido, con la última cuota antes de que empiece; desde ese momento no cambian. Al día siguiente los califica con los datos oficiales. La pestaña muestra ganancia total, aciertos, calendario mensual y detalle por día. Si cambias las reglas de "Hay valor" en `web/index.html`, cámbialas también en `elegir()`.
- `historial/picks.json` lo escribe GitHub en cada ejecución: haz `git pull --rebase` antes de subir cambios y nunca borres ni edites picks pasados. Los del 22-dic-2026 se reconstruyeron con los datos y cuotas de esa madrugada y coinciden con los 19 que mostró la app.
- **Marcador personal, pedido por Mario:** "Mis picks" vive en el teléfono de cada persona (localStorage `mis`) y se califica ahí con `web/cajas.json` (últimos 40 días). No hay cuentas ni servidor. Hay respaldo para copiar y restaurar. No cambies el formato de `mis` sin convertir lo ya guardado.
- **Mis picks sin bloqueo, pedido por Mario:** los personales se guardan cuando la persona quiera, aun con el partido empezado o terminado, y la cuota se puede poner o cambiar después (`q: 0` = falta la cuota y no suma dinero; `ev: null` = agregado sin dato del modelo). `web/registro.json` trae los partidos y jugadores de los últimos 40 días para agregarlos a mano. Los picks de la app (`historial/picks.json`) siguen cerrándose al empezar el partido.
- **Partidos ya empezados, pedido por Mario:** siguen visibles hasta que termina la jornada, con la proyección y las cuotas de antes (`conservar.cjs` los toma del feed publicado). No salen en Picks ni en rachas y no entran en `historial/`. Si una ejecución los pierde, córrela a mano con `recuperar` = número de una ejecución anterior de ese día.
- **Palabras que Mario entiende:** "Paga" contra "Mínimo". No usar "Pagaría", "Debe pagar", "valor" ni "EV" en pantalla. No mostrar precios estimados.
- Las cuotas se piden desde 22 horas antes del partido y, si alcanza el cupo, otra vez cerca del inicio.
- **Solo picks con respaldo de tendencia, pedido por Mario.** `web/reglas.js` (compartido por la app y `resultados.cjs`): 7 de los últimos 10, 60% de los últimos 20 y 55% de la temporada, con 10 juegos o más. Se muestran y registran los 15 mejores por jornada; el resto queda en "Ver otras".
- La tendencia sí aporta: en 2026-27, líneas que el modelo daba cerca de 70% se cumplieron 77% cuando venían de 9 o 10 de 10, y 65% con 4 o menos. Pendiente: incorporarla a `calibrar` y comprobarla con otra temporada.
- **Bet365 no ofrece "Menos de" en props de jugador donde juega Mario**, aunque la API lo reporte. `resumir()` lo descarta y usa la mediana de las otras casas.
- Las versiones por país de una casa (bet365.de, bet365.fr) cuentan como una sola.
- Diseño propio: no copiar la apariencia, logos ni fotos de otras apps.

## Contexto del partido (23-dic-2026, pedido por Mario)

`web/contexto.js` lo comparten el generador, `resultados.cjs` y la app. Se ajustó con 2025-26 y se comprobó con 6,079 proyecciones de 2026-27, usando solo lo conocido antes de cada partido.

| Factor | Resultado | Decisión |
|---|---|---|
| Compañeros ausentes o que vuelven | El que más aporta. RMSE de puntos 6.544 a 6.465 y sesgo +0.73 a +0.30 con todo el ajuste | En la probabilidad |
| Lo que permite el rival, total y por posición | Mejora pequeña | En la probabilidad, a la mitad de fuerza |
| Ritmo, tiros fallados del rival, descanso, localía | Sin mejora | Fuera |
| Tendencia de los últimos 10 | Con el contexto ya casi no agrega | Solo como filtro |

- Mejoran la pérdida logarítmica los 19 mercados (promedio 0.5694 a 0.5643). `CALIBRACION` se rehízo con el contexto: si cambias uno, recalibra el otro.
- Escenario en contra (8% o más): superaron su promedio de 10 juegos en puntos el 32%; normal, 46%; muy a favor, 49%. Avisa mejor lo malo que lo bueno. Un pick bueno no puede tener el escenario en contra (`signo`, límites 1.04 y 0.96).
- Si se supiera con certeza quién falta, el error de puntos bajaría 2.2% en vez de 1.3%. Por eso existe "¿Quién juega?": lo que marca la persona se guarda en su teléfono (`qj-<día>`) y recalcula con `web/motor.js`, una copia de `motor-nba.cjs` que escribe el generador.
- Probabilidad de faltar según juegos seguidos sin jugar: medida. Correcciones por cuotas (con línea: máximo 10%; figura sin línea: mínimo 50%): **suposición sin comprobar**, revísala con el registro.
- Lesiones: `web/lesiones.js` lee la página pública de ESPN (Mario lo autorizó el 23-dic-2026). "Out" cuenta 97% (60% si la fecha estimada de regreso ya llegó), "Day-To-Day" 50% o 25% con líneas abiertas. Esos números son suposición: mídelos con el registro. Con 90% o más el jugador no se proyecta ni sale en picks. Si ESPN falla, sigue la estimación propia. La página no es una API oficial y puede cambiar.
- Rebotes y asistencias potenciales (`rastreo.cjs`, guardado en `historial/rastreo.json`): datos oficiales de la NBA por medio de la copia pública de SportsDataverse en GitHub (`hoopR-nba-stats-raw`, CC BY 4.0, exige atribución; se actualiza cerca de las 8:15 a. m. CR). Rebotes: por juego. Asistencias: la NBA solo publica el acumulado, el juego sale de restar cortes diarios; con más de un juego entre cortes queda sin dato. Cobertura al 23-dic-2026: 98% y 87%. Van al final de cada juego de `j`, después de `campos`. Solo contexto: no entran en la probabilidad hasta probarlos con backtest.
- Intentos de tiro (total, de 2, triples, libres): OddsPapi no tiene esos mercados (revisado el 23-dic-2026 en su lista completa), así que nunca tienen cuota automática ni entran al registro de la app. La sección Intentos sugiere líneas con respaldo y sin escenario en contra; la persona escribe la cuota y desde ahí se califican en Mis picks.
- Resultados la misma noche (Mario lo pidió el 24-dic-2026): `web/marcador.js` lee de ESPN el partido terminado. La app lo pide al abrir Resultados o Inicio, solo para partidos con picks pendientes; el generador hace lo mismo. Queda `prov: true` hasta que el dato oficial lo confirma o corrige. `aprender.cjs` usa solo datos oficiales.
- Mis picks admite combinadas (`k: 'c'`, `legs`) y pegar varios con un código (Resultados, Mis picks, Pegar varios picks): `NBP;AAAA-MM-DD; monto cobro g|p|d|- idPartido/idJugador-o-EQUIPO/mercado/línea/o|u ...; ...`. Los identificadores están en `web/registro.json`. El resultado que dio la casa entra como provisional y el dato oficial lo confirma. Los picks de Mario viven solo en su teléfono: no guardarlos en este repositorio, que es público.
- Ficha: veredicto (`vered`), razones a favor y en contra (`razones`, no cambian la probabilidad) y registro (`registro`). Consulta (`#consulta`): `leeP` entiende jugador, línea y cuota; `responde` usa los mismos cálculos; `paraClaude` abre claude.ai/new?q= con los datos del día en la cuenta de cada quien (sin API ni costo).
- Pendiente de lo aprobado el 31-dic: buscador completo de tendencias, cruce por posición y ritmo, regresos de ausencia en el modelo, hándicaps en observación, picks por origen y por qué fallaron, movimiento de línea.
- `web/index.html` se edita directamente (desde el 29-dic-2026 ya no se arma con archivos aparte).
- `workflow_dispatch` con `forzar=N` renueva las cuotas de los próximos N partidos sin el tope diario (N consultas; no repite las de menos de 1 hora). `por-partido.cjs` deja en el registro los mejores candidatos de cada partido.
- Marcadores de equipo con bajas (`margenBajas`): el impacto de quienes faltan, menos lo que ya venía faltando, mueve el margen 0.27 puntos por unidad, máximo 8. No mueve el total: medido, efecto cero. Resultados de margen (RMSE): 2025-26 14.83 a 14.58; 2026-27 14.44 a 14.34 sabiendo quién falta, y 15.25 a 14.59 en los 54 partidos con bajas grandes. El acierto de ganador en 2026-27 no cambió (63%). Adivinando las bajas no mejora, por eso solo se usa con reporte de ESPN o si la persona marca a alguien.
- Bet365 ya no cuenta para el precio justo. Cada pick guarda `q0`/`j0` (primera cuota y precio justo) y `q`/`j` (últimos antes del partido) para medir si el mercado se mueve a favor.

## Seguimiento y mejora (23-dic-2026, pedido por Mario)

- `aprender.cjs` guarda la última foto antes del partido de todas las líneas de jugador con mercado firme (unas 2,000 en una noche de 15 partidos) y las califica en `historial/lineas/AAAA-MM.csv`. `node aprender.cjs` imprime el informe por mercado y por rango.
- Las líneas de un mismo partido y jugador están relacionadas: juzga por número de partidos, no solo de líneas.
- No cambies el modelo por un mal día. Un cambio (peso 35%, probabilidades de ausencia, quitar mercados) exige 100 partidos o más, mejorar también en días que no se usaron para ajustarlo y la aprobación de Mario.
- GitHub se salta la mayoría de las ejecuciones programadas (2 de unas 15 el 22-dic). Por eso la app vuelve a consultar las lesiones de ESPN al abrirse y recalcula en el teléfono. El registro oficial de picks sigue usando la última ejecución del servidor.

## Rachas, gráfica y valor (23-dic-2026, pedido por Mario)

- Gráfica: las barras siempre son el resultado contra la línea. Minutos, tiros, etc. van encima como barra con borde y escala propia; nunca reemplazan la línea.
- Rachas (`todasR`): vigentes desde 3 de 3 y cortadas (un fallo con 6 aciertos o más, dos fallos con 10 o más). Una línea por jugador, mercado y lado. Solo juegos consecutivos.
- Equipos: filtro "Cara a cara" y tabla de enfrentamientos (temporada pasada y esta), según la etapa que se mira. Informativo.
- Valor de un pick sencillo: el detalle compara lo que se espera (mezcla 35/65) con lo que la cuota necesita (1/cuota).

## Combinadas (23-dic-2026, pedido por Mario)

- `web/combinada.js`: probabilidad conjunta. Partidos distintos: se multiplica. Mismo partido: 40,000 simulaciones con las relaciones medidas en 2025-26 y comprobadas en 2026-27 (mismo jugador muy fuertes, compañeros y rivales casi nulas). Ejemplo 2026-27: puntos y PRA juntos 38% real, 38% calculado, 20% multiplicando.
- Muestra el modelo solo y lo que implica la cuota (1/cuota, con el margen de la casa dentro). El mínimo usa la mezcla 35/65. "Conviene" exige 3% y aguantar 3 puntos menos por pick; si no aguanta dice "por poco".
- Mismo partido: nunca se da veredicto con cuotas multiplicadas; la persona escribe la cuota de su casa.
- La combinada vive en el teléfono (`comb-<día>`). Todavía no se guarda en Mis picks ni se califica.

## Diseño (23-dic-2026, pedido por Mario; reemplaza el anterior)

- Nombre: **NBPicks** (elegido por Mario). Paleta elegida por Mario con los colores de su equipo, Orlando: fondo negro, azul claro para selección y navegación, plata y blanco; menta = se cumple o paga bien, coral = no se cumple, ámbar = duda. Ícono propio: canasta con tres barras. No usar el escudo del equipo. Letra Archivo, 14 px de base. Colores en variables al inicio de `web/index.html`.
- Firma visual: la probabilidad del modelo dibujada como la línea de tres. Equipos con una camiseta propia, igual para todos, en sus dos colores y con la abreviatura. No usar escudos ni logos oficiales (equipos o casas): son marcas registradas y la app es pública. La casa que mejor paga lleva fondo.
- Inicio (buscador, partidos, picks destacados, rachas vigentes, semana, bajas y dudas), Picks (Mejores / Más probables), Partidos y Resultados, en barra inferior.
- Detalle: gráfica que puede mostrar minutos, tiros, etc., y filtros de sede, minutos, tipo de rival y con o sin un compañero. Los filtros son de exploración: no cambian la probabilidad.
- "Menos de" sí es pick. Se muestran las casas que lo ofrecen con su cuota; en verde, las que llegan al mínimo. El registro usa la mediana de esas casas.

## Cómo trabajar con Mario

- Es analista de datos (Power BI, Tableau, Excel), pero no programa. Explica en español, con pasos numerados y sin jerga.
- Haz tú todo el trabajo técnico. Si él debe tocar algo, indícale botón por botón.
- Una sola fase a la vez. Al terminar: ejecuta las pruebas, resume qué cambió, dile qué revisar y detente hasta que apruebe.
- Si algo exige pagar, dilo y propone una alternativa gratuita.

## Reglas que no se negocian

1. **Nunca inventar datos.** Si falta algo, la app muestra "Sin datos".
2. **Sin fuga de información.** Cada proyección usa solo datos anteriores al partido.
3. **Las claves van en los secretos de GitHub.** Nunca en el código, en los JSON publicados ni en los registros. El repositorio es público.
4. **La palabra "valor" se gana.** Hasta aprobar la Fase 5, todo dice "En prueba".
5. **Mostrar siempre** probabilidad, tamaño de muestra y hora de actualización. Nada de "apuesta segura".
6. Fechas en `America/Costa_Rica`. El calendario viene en UTC: conviértelo.

## Arquitectura (sin servidor)

```
GitHub Actions, varias veces al día
  1. Descarga estadísticas, calendario y cuotas
  2. Ejecuta motor-nba.cjs y simulador-partido.cjs
  3. Publica archivos JSON
        |
GitHub Pages sirve la app (HTML, CSS y JavaScript)
        |
iPhone: app web instalada en la pantalla de inicio
```

GitHub Pages gratuito exige repositorio público. En repositorios públicos GitHub Actions no cobra los equipos estándar.

## Datos

### Estadísticas: SportsDataverse (gratis, sin clave)

Base: `https://github.com/sportsdataverse/sportsdataverse-data/releases/download/`

| Contenido | Archivo |
|---|---|
| Jugadores | `espn_nba_player_boxscores/player_box_2027.csv` |
| Equipos | `espn_nba_team_boxscores/team_box_2027.csv` |
| Calendario | `espn_nba_schedules/nba_schedule_2027.csv` |

El año es el de cierre: 2027 significa temporada 2026-27. Existe también 2026.

Comprobado el 21-dic-2026: 425 partidos, hasta el 20 de diciembre, sin duplicados; la suma de puntos de los jugadores coincide con el marcador en todos.

Cuidados:
- Usar `season_type` 2 (temporada regular) y 3 (playoffs). El 5 aparece aparte: exclúyelo.
- Excluir los equipos del Juego de Estrellas: STARS, STRIPES y WORLD.
- Contar solo jugadores con `minutes` mayor que 0.
- Algunas filas de equipo no traen estadísticas: omítelas en los ratings.
- La columna `sc_poss` no son posesiones completas. Calcular: `FGA + 0.44*FTA - rebotes ofensivos + total_turnovers`, y promediar ambos equipos.
- Es una fuente comunitaria. Si no se actualiza en 36 horas, la app debe avisar en pantalla.
- No usar stats.nba.com ni `nba_api` desde GitHub: bloquea servidores en la nube.

### Marcador por cuarto

Está en el calendario: `home_linescores` y `away_linescores` (texto con `'period'` y `'value'`). Comprobado en 1,740 partidos: la suma de los cuartos coincide con el marcador final. Los datos de jugador son por partido completo. Los props de jugador del 1C se podrían derivar del jugada a jugada (`espn_nba_pbp/play_by_play_2027.parquet`); evalúalo en la Fase 2 y no los ofrezcas antes de probarlos.

### Cuotas: OddsPapi (funcionando)

- `cuotas-oddspapi.cjs` usa el secreto `ODDSPAPI_KEY`. Plan gratuito: 250 consultas al mes; `/account` no gasta. Cada partido gasta 1 y trae más de 300 casas. El script reparte el cupo y guarda todo en `.cache-cuotas/`.
- Comprobado el 22-dic-2026: 3 partidos, 4,099 líneas, 1,366 con precio de Bet365.
- Bet365 trae, en props, casi solo el lado "Más de". Para "Menos de" se muestra la mediana de las otras casas ("Otras pagan").
- **Precio justo:** mediana sin margen de las casas que ofrecen ambos lados. Es "firme" con 3 o más.
- **DoradoBet no se conecta, por decisión de Mario.** Usa las casas de la API como referencia y escribe a mano la cuota de DoradoBet.
- Hay props de jugador en el 1C y dobles-dobles disponibles; el modelo todavía no los cubre.
- Los registros de GitHub Actions son públicos: nunca imprimas la clave ni la respuesta de `/account`.

### Lesiones

No hay fuente gratuita confirmada. En la Fase 1 busca una; mientras tanto, la app permite marcar "No juega" o cambiar los minutos a mano y recalcula.

## Mercados

**Equipo**, en 1er cuarto (1C), 1er tiempo (1T) y final: ganador, hándicap, total y puntos por equipo.

**Jugador** (claves de `MERCADOS` en `motor-nba.cjs`):

| Clave | Mercado | Clave | Mercado |
|---|---|---|---|
| pts, reb, ast | Puntos, rebotes, asistencias | fga, fgm | Tiros de campo intentados, hechos |
| stl, blk, tov | Robos, bloqueos, pérdidas | t2a, t2m | Tiros de 2 intentados, hechos |
| pra | PTS+REB+ASI | tpa, tpm | Triples intentados, hechos |
| pr, pa, ra | PTS+REB, PTS+ASI, ASI+REB | fta, ftm | Libres intentados, hechos |
| sb | ROB+BLO | | |

## El modelo

Tres archivos: `motor-nba.cjs` (jugadores y valor), `simulador-partido.cjs` (enfrentamientos) y `motor-nba.test.cjs` (pruebas de ambos). Úsalos como base; no los reescribas desde cero.

### Enfrentamientos
- Simula cada posesión: pérdida, tiro de 2, triple, tiros libres, rebote ofensivo y segunda oportunidad.
- Usa ritmo, pérdidas, libres, selección de tiro, acierto de 2, de 3 y de libres, y rebote ofensivo; en ataque y en defensa, corregidos por rival, con más peso a lo reciente. Incluye localía y prórroga.
- 1C, 1T y final salen de la misma simulación, así que son coherentes entre sí.
- El usuario elige 1,000, 5,000, 10,000 o 25,000 simulaciones. Corre en el teléfono; 5,000 tardan alrededor de una décima de segundo en computadora.
- Muestra márgenes y zonas de marcador (110-119 / 100-109). Un marcador exacto rara vez supera 0.3%: enséñalo como curiosidad.
- Más simulaciones reducen el ruido, no los errores del modelo. No presentes 25,000 como "más acertado".
- `ratingsEquipos` y `simularPartido` de `motor-nba.cjs` son la versión simple: consérvalos como referencia que el simulador debe igualar o superar.

### Jugadores
- Proyecta minutos (más peso a lo reciente) y producción por minuto (memoria más larga), y simula 10,000 partidos. Todos los combos salen de la misma simulación. Pasar siempre la probabilidad por `calibrar(p, mercado, pRef)` antes de mostrarla o calcular valor.

### Valor
- Quita el margen de la casa, mezcla 35% modelo y 65% mercado, y calcula `EV = (1 - push) x (probabilidad x cuota - 1)`.
- Marca valor solo si EV >= 3%, hay 15 juegos o más, el jugador no está en duda y la cuota tiene menos de 3 horas.
- Si modelo y mercado difieren más de 15 puntos, mostrar "Revisar": casi siempre falta una noticia.
- Varios mercados del mismo jugador o partido están relacionados: agrúpalos y no los cuentes como oportunidades independientes.
- Tendencias (últimos 5, 10, 20, temporada, local o visita, contra el rival) son contexto y no se suman a la probabilidad.

### Resultados de partida

Ajustado con 2025-26 y evaluado con 2026-27 hasta el 20 de diciembre, usando solo datos anteriores a cada partido.

**Enfrentamientos**, 425 partidos. Error medio en puntos; la referencia es decir siempre el promedio de la temporada.

| Etapa | Hándicap: modelo | Referencia | Total: modelo | Referencia |
|---|---|---|---|---|
| 1C | 6.97 | 7.07 | 6.65 | **6.49** |
| 1T | 8.94 | 9.43 | 9.33 | 9.39 |
| Final | 11.23 | 12.23 | 14.77 | 14.81 |

Acierta 63.1% de los ganadores. El rango que debe contener el 80% de los resultados contiene entre 78% y 84%.

**Jugadores**, 6,078 casos. En los 19 mercados supera al promedio de 10 juegos (RMSE) y al porcentaje de aciertos en 10 juegos (Brier). Las líneas de la prueba son simuladas, **no cuotas reales**. Muestra:

| Mercado | RMSE modelo | RMSE promedio 10 | Brier modelo | Brier 10 juegos |
|---|---|---|---|---|
| Puntos | 6.55 | 6.66 | 0.241 | 0.256 |
| Rebotes | 2.58 | 2.66 | 0.236 | 0.254 |
| Asistencias | 2.01 | 2.07 | 0.233 | 0.249 |
| Robos | 1.01 | 1.04 | 0.222 | 0.238 |
| Bloqueos | 0.77 | 0.80 | 0.194 | 0.208 |
| Pérdidas | 1.32 | 1.36 | 0.231 | 0.249 |
| Triples hechos | 1.35 | 1.39 | 0.216 | 0.230 |
| Tiros intentados | 3.89 | 3.94 | 0.241 | 0.257 |
| PRA | 8.35 | 8.49 | 0.245 | 0.255 |

### Problemas conocidos, por resolver en la Fase 2
- Totales: no aportan sobre el promedio, y en 1C son peores. Proyecta 1.5 a 1.7 puntos de más.
- Triples de jugadores que casi no tiran de 3: proyecta de más, porque los acerca demasiado al promedio de la liga.
- Prórrogas: simula 2.4% y ocurre cerca de 4%.
- Jugadores: proyecta de más en puntos (+0.7) y PRA (+0.9), sin corregir todavía. La exageración en los extremos ya se corrige con `calibrar`, que sirve para principales y alternas. En 2026-27, con unas 27,000 líneas de 63% a 73%, decía 67.8% y ocurrió 67.9%. Con la primera versión, en 2026-27, los picks de puntos con 60% o más decían 64% y ocurrió 65.7% (antes decían 68.2%).
- Falta usar: rival y ritmo para jugadores, descanso y noches consecutivas, viajes, bajas. Agrega cada factor solo si mejora la prueba.

## Fases

Varias piezas ya existen: revísalas, pruébalas y complétalas; no las rehagas.

### Fase 1. Datos
Activar GitHub Pages con la tarea automática, crear el conector de Bet365, probarlo con una jornada real y agregar validaciones. Empieza a guardar cuotas con su hora desde ya: ese historial no se recupera después.
**Mario:** crea la clave gratuita de OddsPapi y la guarda como secreto `ODDSPAPI_KEY`; compara 5 box scores con NBA.com.
**Listo cuando:** los 5 coinciden y repetir la descarga no duplica nada.

### Fase 2. Modelo
Conecta el motor, reproduce las tablas anteriores y corrige los problemas conocidos. Agrega un ajuste a la vez y consérvalo solo si mejora 2025-26; confirma al final con 2026-27.
**Mario:** revisa 10 proyecciones de jugadores que conozca y señala las que no tengan sentido.
**Listo cuando:** iguala o mejora las tablas y hay proyecciones para los partidos del día.

### Fase 3. Pantallas
- **Hoy:** partidos con marcador proyectado, hándicap y total.
- **Enfrentamiento:** cualquier par de equipos, número de simulaciones, etapa (1C, 1T, final), márgenes, zonas de marcador y ajuste por bajas.
- **Jugador:** estadística, línea y minutos ajustables, probabilidad, distribución, últimos 10 y tendencias.
- **Valor:** lista por EV. Vacía es normal: "Hoy no hay valor".
- **Mi línea:** entrada manual para Bet365 y DoradoBet.

Primero muestra a Mario 2 o 3 propuestas visuales con imágenes. Diseño para 375 px, áreas táctiles de 44 px y modo oscuro.
**Mario:** elige la propuesta y prueba en su iPhone.

### Fase 4. Instalación en iPhone
App web instalable: manifiesto, icono, pantalla completa y última información disponible sin conexión.
**Mario:** Safari > Compartir > Agregar a inicio.
**Listo cuando:** abre desde el icono, sin barra del navegador.

### Fase 5. Prueba contra el mercado
Registra automáticamente cada pronóstico, su cuota, la última cuota capturada antes del partido y el resultado.
**Se aprueba por mercado y etapa cuando:** hay 300 pronósticos o más con cuota real, la calibración se desvía menos de 3 puntos en los tramos con muestra suficiente y el Brier iguala o supera al del mercado sin margen.
**Mario:** no cambia los criterios a mitad de camino. Lo que no aprueba sigue "En prueba".

### Fase 6. Seguimiento
Panel "¿Cómo va el modelo?" con acierto, calibración y comparación con la última cuota capturada. Aviso si la calidad cae.
