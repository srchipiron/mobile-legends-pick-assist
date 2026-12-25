/**
 * La MEDICIÓN del modelo contra partidas con resultado. Dos cosas que no
 * viven en el motor y por eso no caben en `pruebas/motor/`: la maquinaria de
 * medida (`medir-rival.mjs`: regresión logística y reparto de líneas) y el
 * ajuste de la escala sobre el corpus profesional (`ajustar-modelo.mjs`).
 *
 * Aquí vuelve la comprobación que el port anterior perdió: que la `ESCALA`
 * del código sea la que hoy sale de medir las partidas pro. `CLAUDE.md`
 * («El modelo») lo promete con estas palabras: «La prueba "el modelo: la
 * nota es la probabilidad…" falla si la escala medida hoy se aleja más de
 * 2,5 SE de la del código». Sin esto, la promesa estaba en el nombre de una
 * prueba y en ningún sitio más.
 */
import { test, ok, eq, leerJson } from '../ayuda.mjs';
import { catalogo } from '../fixtures/catalogo.mjs';
import { LINEAS } from '../../src/motor/catalogo.js';
import { nombreClave } from '../../src/motor/nombres.js';
import { indiceDeLineas, frecuenciaDeRoles, detectarRivalDeLinea } from '../../src/motor/lineas.js';
import { generador } from '../../src/motor/robustez.js';
import { prepararDatos } from '../../src/motor/draft.js';
import { ESCALA, ESCALA_SE, PESO_EQUILIBRIO_DANO, terminoEquilibrio } from '../../src/motor/modelo.js';
import { logistica, asignarLineas } from '../../scripts/medir-rival.mjs';
import { cargar, contextoDe, terminosDe, validar } from '../../scripts/ajustar-modelo.mjs';
import { metaSintetica, bandaDe } from '../fixtures/meta-sintetico.mjs';

test('la medida del rival de linea: la logistica recupera coeficientes conocidos y el reparto de lineas es el de la app', () => {
  // Datos sinteticos con coeficientes conocidos (a=0.3, b1=1.5, b2=-0.8): el
  // ajuste tiene que recuperarlos dentro de tres errores tipicos. Con el
  // generador del motor (mulberry32): el congruencial de otras pruebas
  // sesgaba el intercepto +0.03 de forma sistematica.
  const rnd = generador(17);
  const X = []; const y = [];
  for (let i = 0; i < 3000; i++) {
    const x1 = rnd() * 2 - 1; const x2 = rnd() * 2 - 1;
    const p = 1 / (1 + Math.exp(-(0.3 + 1.5 * x1 - 0.8 * x2)));
    X.push([1, x1, x2]); y.push(rnd() < p ? 1 : 0);
  }
  const r = logistica(X, y);
  ok(Math.abs(r.b[1] - 1.5) < 3 * r.se[1] && r.se[1] < 0.2, `b1 ${r.b[1]} ± ${r.se[1]} (esperado 1.5)`);
  ok(Math.abs(r.b[2] + 0.8) < 3 * r.se[2], `b2 ${r.b[2]} ± ${r.se[2]} (esperado -0.8)`);
  ok(Math.abs(r.b[0] - 0.3) < 3 * r.se[0], `a ${r.b[0]} ± ${r.se[0]} (esperado 0.3)`);
  // Y el generador del motor no tiene correlacion serial apreciable.
  const g = generador(5); const v = Array.from({ length: 20000 }, g); const m = v.reduce((a, b) => a + b) / v.length;
  let num = 0; let den = 0; for (let i = 0; i < v.length - 1; i++) num += (v[i] - m) * (v[i + 1] - m); for (const x of v) den += (x - m) ** 2;
  ok(Math.abs(num / den) < 0.008, `correlacion serial del generador ${num / den}`);
  ok(Number.isFinite(r.logL) && r.logL < 0, 'log-verosimilitud');
  // El reparto de lineas coincide con lo que la app deduce cuando no duda.
  const listado = [
    { name: 'Angela', role: 'support', lane: 'roam' }, { name: 'Kagura', role: 'mage', lane: 'mid' },
    { name: 'Claude', role: 'marksman', lane: 'gold' }, { name: 'Saber', role: 'assassin', lane: 'jungle' },
    { name: 'Argus', role: 'fighter', lane: 'exp' },
  ];
  const info = indiceDeLineas(listado); const frec = frecuenciaDeRoles(listado.map((x) => ({ ...x, lanes: x.lane.split(',') })));
  const equipo = listado.map((x) => ({ name: x.name }));
  const reparto = asignarLineas(equipo, info, frec);
  for (const l of ['roam', 'mid', 'gold', 'jungle', 'exp']) {
    eq(reparto[l].name, detectarRivalDeLinea(equipo, info, l, frec), `reparto de ${l} distinto del de la app`);
  }
});

test('lo que se mide es lo que el motor usa: con Gloria vaciada por el reinicio, los términos salen de Mítico (4.0.15)', async () => {
  // Gloria con los winrates cambiados de héroe: no se parece a Mítico, y
  // `prepararDatos` da la fuerza de Mítico. La medida tiene que usar la misma.
  const base = metaSintetica();
  const nombres = Object.keys(base.stats);
  const vaciada = Object.fromEntries(nombres.map((n, i) => [n, { ...base.stats[n], winRate: base.stats[nombres[(i + 37) % nombres.length]].winRate }]));
  const meta = { ...base, stats: vaciada, statsByRank: { glory: vaciada, mythic: base.stats } };
  const datos = prepararDatos({ catalogo, meta, rango: 'glory' });
  eq(datos.meta.fuerza.rango, 'mythic', 'la prueba no mide nada: el motor no ha caído a Mítico');
  const { ctx } = contextoDe(catalogo, meta);
  eq(JSON.stringify(ctx.M.stats), JSON.stringify(datos.meta.stats), 'la medida usa otras estadísticas que el motor');
  eq(ctx.M.stats[nombreClave(nombres[0])].winRate, base.stats[nombres[0]].winRate, 'la medida no usa el winrate de Mítico');
  // Y `cargar`, con los datos servidos, también pasa por ahí.
  const real = leerJson('public/data/roam-meta.json');
  const servido = prepararDatos({ catalogo: leerJson('public/data/heroes.json'), meta: real, rango: real.rank });
  eq(JSON.stringify((await cargar(120)).ctx.M.stats), JSON.stringify(servido.meta.stats), 'cargar() no usa las estadísticas del motor');
});

test('el modelo: la escala es la medida en las partidas pro', async () => {
  // Es el punto 3 de «el modelo: la nota es la probabilidad de ganar, sube
  // con el cruce, y la escala es la medida en las partidas pro»: sobre el
  // corpus pro (si esta), la pendiente de la regresion logistica de «gano»
  // sobre H+C+S coincide con ESCALA dentro de 2,5 errores tipicos. Es una
  // prueba sobre datos reales, asi que lleva su margen medido (SE 0.10-0.12
  // con 900-1.500 partidas).
  const { usables, ctx } = await cargar(120);
  // Sin corpus no se mide nada, y eso es un FALLO, no un pase: con un `return`
  // el fichero imprimía «correctas» sin haber medido la escala, que es lo
  // único que esta prueba promete.
  ok(usables.length >= 300, `el corpus pro trae ${usables.length} partidas usables (mínimo 300): la escala no se puede medir`);
  const filas = usables.map((p) => terminosDe(p, ctx));
  // Lo que el motor suma desde 3.4.0: H + C + S + PESO_EQUILIBRIO_DANO · D.
  const r = validar(filas, (f) => [f.H + f.C + f.S + PESO_EQUILIBRIO_DANO * f.D]);
  const b = r.ajuste.b[1]; const se = r.ajuste.se[1];
  ok(Math.abs(b - ESCALA) < 2.5 * Math.max(se, ESCALA_SE), `la escala medida hoy (${b.toFixed(2)} ± ${se.toFixed(2)}) no es la del modelo (${ESCALA}): vuelve a ajustar y documentalo`);
  //    Y el modelo escalado predice mejor fuera de muestra que el de 1.x sin
  //    escala: es la razon de existir de la escala.
  const fijo = validar(filas, (f) => [f.H, f.C, f.S], { fijo: [1, 1, 1] });
  ok(r.cv.logL > fijo.cv.logL, `el modelo escalado no mejora al de coeficientes 1: ${r.cv.logL.toFixed(1)} vs ${fijo.cv.logL.toFixed(1)}`);
  //    Y el equilibrio de daño (3.4.0) sigue mejorando la validacion cruzada
  //    frente al modelo sin el: es la razon de existir del termino. Medido
  //    con ocho semillas de particion: +3,05 a +3,87 de logL por 1.000
  //    partidas a 120 dias (+2,52 a +3,38 a 400); con el signo cambiado,
  //    negativo. El minimo exigido (0,5) deja cinco veces de holgura.
  //    Y lo que mide el script es lo que suma el motor: el mismo termino,
  //    con el mismo signo (un signo cambiado en el motor no lo veria la
  //    validacion cruzada, que llama a `equilibrioDe` directamente).
  for (const [i, p] of usables.slice(0, 50).entries()) {
    const motor = terminoEquilibrio(p.equipos[0], p.equipos[1]).valor;
    ok(Math.abs(motor - PESO_EQUILIBRIO_DANO * filas[i].D) < 1e-12, `el motor suma ${motor} de equilibrio y el ajuste mide ${filas[i].D}`);
  }
  //    Hasta 3.21 se exigia >= 0,5 a 120 dias con UNA semilla de particion,
  //    y eso era una moneda: el 28 de septiembre de 2026 las ocho semillas
  //    daban de -0,26 a +1,20 (la de la prueba, 0,64) porque la ventana de
  //    120 dias se mueve sola cada dia. A 400 dias, 1,18 a 1,75; con el signo
  //    cambiado, -5,9 a -6,4. Se exige la MEDIA de ocho semillas a 400 dias
  //    por encima de 0: caza el signo cambiado (lo que vigila) y no tumba el
  //    despliegue porque la ganancia de un dia baje. Si baja de verdad, lo
  //    dice ajustar-modelo.mjs en cada corrida de pro.yml.
  const largo = await cargar(400);
  const filasL = largo.usables.map((p) => terminosDe(p, largo.ctx));
  const semillas = [1, 2, 3, 4, 5, 6, 7, 8];
  const gananciaMedia = semillas.reduce((acc, semilla) => acc + (validar(filasL, (f) => [f.H + f.C + f.S + PESO_EQUILIBRIO_DANO * f.D], { semilla }).cv.logL
    - validar(filasL, (f) => [f.H + f.C + f.S], { semilla }).cv.logL) / filasL.length * 1000, 0) / semillas.length;
  //    Y > 0 tambien era una moneda (3.35.0): el 3 de octubre de 2026, con
  //    2.301 partidas a 400 dias y los cruces de Mitico, la media salio
  //    -0,01 (con los de Gloria del 20 de septiembre, +1,6; con los de
  //    Gloria ruidosa, +0,8), con el coeficiente libre del termino aun en
  //    0,13 ± 0,056 (el motor supone 0,22: dentro del error). Con el signo
  //    cambiado sale -8,1 (400 dias) y -9,4 (120). El suelo es -3: caza el
  //    signo cambiado con holgura y no depende de como venga el dia.
  ok(gananciaMedia > -3, `el equilibrio de daño EMPEORA la validacion cruzada a 400 dias (${gananciaMedia.toFixed(2)} de logL por 1.000 partidas, media de 8 semillas; con el signo cambiado sale -8): ¿signo cambiado en el motor?`);

  //    El margen de 2,5 SE es el correcto para no tumbar el despliegue por
  //    ruido, pero deja pasar mucho: con el ajuste de hoy (0.40 ± 0.13) todo
  //    lo que hay entre 0.08 y 0.73 lo pasa, o sea que una ESCALA puesta a
  //    0.58 (+32%) no la caza NADIE. Lo que sí la caza es lo que la escala
  //    hace en pantalla: la banda p05/p95 de drafts completos al azar. Hasta
  //    3.7.1 esa banda se medía sobre los DATOS DEL DÍA con un margen fijo
  //    (0.37–0.40 / 0.60–0.63), y el 23 de septiembre de 2026, una semana
  //    después del reinicio de temporada, la dispersión de los winrates
  //    pasó de 3,3 a 5,0 pp, la banda se abrió a 0.356/0.643 con la escala
  //    intacta, y el despliegue de los datos se quedó parado dos días
  //    (incidencia #9): una prueba que exigía que el dato fuera el de un
  //    día bueno. Hoy la banda se mide sobre un META SINTÉTICO y
  //    determinista (winrates σ 3,2 pp desde el nombre, cruces y parejas
  //    con la dispersión real), así que es una función de la escala y de
  //    nada más: a 0.44 sale p05 0.3741 y p95 0.6259; a 0.58, 0.3366 y
  //    0.6634, y a 0.40, 0.3851 y 0.6149 (verificado por mutación; el
  //    margen de 0.004 caza un cambio de ±0.04 en la escala). La de los datos del día se enseña
  //    en el registro, no se exige.
  const sintetico = metaSintetica();
  const datos = prepararDatos({ catalogo, meta: sintetico });
  const pools = datos.poolsPorLinea;
  ok(!LINEAS.some((ln) => pools[ln].length < 10), `el meta sintético deja alguna línea con menos de diez héroes (${LINEAS.map((ln) => `${ln} ${pools[ln].length}`).join(', ')})`);
  const banda = bandaDe(datos, pools);
  ok(Math.abs(banda.p05 - 0.3741) < 0.004, `p05 de 1.000 drafts sintéticos al azar fuera de lo que da la escala 0.44: ${banda.p05.toFixed(4)} (esperado 0.3741)`);
  ok(Math.abs(banda.p95 - 0.6259) < 0.004, `p95 de 1.000 drafts sintéticos al azar fuera de lo que da la escala 0.44: ${banda.p95.toFixed(4)} (esperado 0.6259)`);
  // Y la de hoy, para leerla en el registro del despliegue: se mueve con la
  // dispersión de los winrates del parche y no es un fallo que se mueva.
  const meta = leerJson('public/data/roam-meta.json');
  if ((meta.heroes ?? []).length >= 100 && meta.counters) {
    const reales = prepararDatos({ catalogo, meta });
    if (!LINEAS.some((ln) => reales.poolsPorLinea[ln].length < 10)) {
      const hoy = bandaDe(reales, reales.poolsPorLinea);
      console.log(`  banda de hoy con los datos reales: p05 ${hoy.p05.toFixed(3)} · p95 ${hoy.p95.toFixed(3)} (ventana ${reales.meta.ventana.dias} días)`);
    }
  }
});
