/**
 * Las hojas y lo que se toca a contrarreloj: atrás y Escape cierran la hoja
 * sin salir de la app, el foco entra y vuelve, Intro elige el prefijo, la
 * fila de maestría no salta al escribir, los chips de baneo no se mueven,
 * los plurales, el nº1 en la primera pantalla, el pie con teclado y la
 * limpieza de nombres fantasma. Cada una nació de un fallo real (CLAUDE.md).
 */
import { servirDist, abrirNavegador, paginaCon, test, after, ok, eq, abrirAjustes } from './navegador.mjs';

const { url, cerrar } = await servirDist();
/** El motor con los datos que sirve dist/, con Gloria pedida (lo que ve la app sin rango guardado). */
async function datosServidos() {
  const { readFile } = await import('node:fs/promises');
  const motor = await import('../../src/motor/draft.js');
  const leerJson = async (f) => JSON.parse(await readFile(new URL(`../../dist/data/${f}`, import.meta.url), 'utf8'));
  return { motor, datos: motor.prepararDatos({ catalogo: await leerJson('heroes.json'), meta: await leerJson('roam-meta.json'), rango: 'glory' }) };
}
/** De qué rango sale la fuerza con los datos servidos. */
const decisionDeRango = async () => (await datosServidos()).datos.meta.fuerza;
const navegador = await abrirNavegador();
after(async () => {
  await navegador.close();
  await cerrar();
});
const LINEA = { 'roam-picker:linea': 'roam' };
const PICKS = { enemies: ['Layla', 'Fanny', 'Pharsa'], allies: ['Chou'], bans: ['Hirara'], enemyRoam: null, fase: 'picks' };
const con = (draft, extra = {}, viewport) => paginaCon(navegador, url, { viewport, almacen: { ...LINEA, 'roam-picker:draft': draft, ...extra } });

test('el selector de rango dice de qué rango son los cruces y de cuál las builds, cada uno con el suyo (3.37.0)', async () => {
  // Con los datos servidos: cruces y parejas de `relaciones.rango` (Mítico
  // mientras Gloria se rellena) y builds del rango de la ingesta.
  const { readFile } = await import('node:fs/promises');
  const meta = JSON.parse(await readFile(new URL('../../dist/data/roam-meta.json', import.meta.url), 'utf8'));
  const cruces = meta.relaciones?.rango ?? meta.rank;
  const etiqueta = { epic: 'Epic', legend: 'Legend', mythic: 'Mythic', glory: 'Glory' };
  const { contexto, pagina, errores } = await con(PICKS, { 'roam-picker:rank': 'glory' });
  await abrirAjustes(pagina);
  const notas = await pagina.locator('.rank-picker + .build-nota').allInnerTexts();
  if (cruces === meta.rank) eq(notas.length, 0, `con todo del rango elegido sale una nota: ${notas}`);
  else ok(notas.length === 1 && notas[0].includes(etiqueta[cruces]) && notas[0].includes(`builds de ${etiqueta[meta.rank]}`), `la nota no dice el rango de cada cosa: ${notas}`);
  ok(!errores.length, `errores de página: ${errores}`);
  await contexto.close();
});

test('con Ajustes abierto a 360x640 la lista sigue viéndose', async () => {
  const { contexto, pagina, errores } = await con(PICKS, {}, { width: 360, height: 640 });
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(300);
  const alto = await pagina.locator('.results').evaluate((e) => e.getBoundingClientRect().height);
  const scroll = await pagina.evaluate(() => document.scrollingElement.scrollHeight);
  ok(alto > 300 && scroll > 640, `con Ajustes abierto los resultados miden ${Math.round(alto)} px y la página mide ${scroll}`);
  ok(!errores.length, `errores: ${errores}`);
  await contexto.close();
});

test('atrás y Escape cierran la hoja sin salir de la app, y cerrar por botón retira la entrada de historial', async () => {
  const { contexto, pagina } = await con(PICKS);
  await pagina.locator('.side.enemy .slot.empty').first().click(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 1, 'no se abre el selector');
  await pagina.goBack(); await pagina.waitForTimeout(300);
  ok(await pagina.locator('[role=dialog]').count() === 0 && pagina.url().startsWith(url), 'atrás no cierra el selector o sale de la app');
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  await pagina.locator('.more .tools .reset').nth(1).click(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 1, 'no se abre Partidas');
  await pagina.keyboard.press('Escape'); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 0, 'Escape no cierra Partidas');
  await pagina.locator('.more .tools .reset').nth(0).click(); await pagina.waitForTimeout(300);
  await pagina.locator('[role=dialog] .close').first().click(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 0, 'el botón no cierra Maestría');
  ok(await pagina.evaluate(() => history.state?.hoja == null), 'al cerrar por botón no se retira la entrada de historial');
  await contexto.close();
});

test('Intro elige el prefijo y la fila de maestría no salta al escribir', async () => {
  const { contexto, pagina } = await con(PICKS, { 'roam-picker:mastery': { Khufra: { games: 40, winRate: 0.6 } } });
  // El primer hueco de tu equipo es «Tú» (tu pick, solo tu pool): el de un compañero es el siguiente.
  await pagina.locator('.side.ally .slot.empty:not(.yo)').first().click(); await pagina.waitForTimeout(300);
  await pagina.locator('.sheet input').fill('la'); await pagina.waitForTimeout(150);
  const primero = (await pagina.locator('.hero-grid button').first().textContent()).trim();
  ok(/^La/.test(primero), `con «la» el primero no empieza por La: ${primero}`);
  await pagina.locator('.sheet .close').click(); await pagina.waitForTimeout(200);
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  await pagina.locator('.more .tools .reset').nth(0).click(); await pagina.waitForTimeout(300);
  const fila = pagina.locator('.mastery-row').nth(3);
  const nombre = (await fila.locator('span').first().textContent()).trim();
  const y0 = await fila.evaluate((e) => e.getBoundingClientRect().top);
  await fila.locator('input').first().fill('4'); await pagina.waitForTimeout(200);
  const y1 = await pagina.locator('.mastery-row', { hasText: nombre }).first().evaluate((e) => e.getBoundingClientRect().top);
  ok(Math.abs(y0 - y1) < 2, `la fila de ${nombre} salta al escribir (${Math.round(y0)} → ${Math.round(y1)})`);
  await contexto.close();
});

// 3.60.7: una fila con partidas y sin winrate se descartaba sin decir nada,
// y guardar sin tocar redondeaba a un decimal lo guardado.
test('el editor de maestría no cierra con una fila a medias y no toca las filas sin tocar', async () => {
  const guardada = { Khufra: { games: 40, winRate: 0.50637, desde: 1000 } };
  const { contexto, pagina, errores } = await con(PICKS, { 'roam-picker:mastery': guardada });
  const leerMaestria = () => pagina.evaluate(() => JSON.parse(localStorage.getItem('roam-picker:mastery') ?? 'null'));
  const abrir = async () => { await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200); await pagina.locator('.more .tools .reset').nth(0).click(); await pagina.waitForTimeout(300); };
  const guardar = () => pagina.locator('.sheet-head .close').nth(1).click();
  await abrir();
  const fila = pagina.locator('.mastery-row', { hasText: 'Tigreal' }).first();
  await fila.locator('input').first().fill('30');
  await guardar(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('.mastery-list').count(), 1, 'la hoja se cierra con una fila sin winrate');
  ok(/bad/.test(await fila.locator('input').nth(1).getAttribute('class')), 'no se marca el winrate que falta');
  await fila.locator('input').nth(1).fill('55');
  await guardar(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('.mastery-list').count(), 0, 'con la fila completa no se cierra');
  const m = await leerMaestria();
  eq(m.Tigreal?.games, 30, 'la fila completada no se guarda');
  eq(JSON.stringify(m.Khufra), JSON.stringify(guardada.Khufra), `la fila sin tocar cambia al guardar: ${JSON.stringify(m.Khufra)}`);
  ok(!errores.length, `errores de página: ${errores}`);
  await contexto.close();
});

test('los chips del siguiente baneo no se mueven: el tocado se queda tachado y el nuevo entra al final', async () => {
  const { contexto, pagina } = await con({ enemies: [], allies: [], bans: [], enemyRoam: null, fase: 'baneos' });
  const chips = pagina.locator('.proximos .chip');
  const antes = await chips.allTextContents();
  eq(antes.length, 8, 'no hay ocho baneos probables');
  const pcts = (await pagina.locator('.proximos .chip-pct').allTextContents()).map((t) => parseInt(t, 10));
  ok(pcts.every((p, i) => i === 0 || p <= pcts[i - 1]), `no van ordenados por tasa de ban: ${pcts.join(' ')}`);
  await chips.first().click(); await pagina.waitForTimeout(300);
  const despues = await chips.allTextContents();
  ok(despues[0] === antes[0] && await chips.first().evaluate((e) => e.classList.contains('elegido')), 'el chip tocado no sigue el primero, tachado');
  ok(despues.length === antes.length + 1 && !antes.includes(despues.at(-1)), `no entra un candidato nuevo al final (${despues.length} chips)`);
  ok(/1\/10/.test(await pagina.locator('.brand .freshness:not(.version)').innerText()), 'no cuenta 1/10');
  await chips.first().click(); await pagina.waitForTimeout(300);
  ok(/0\/10/.test(await pagina.locator('.brand .freshness:not(.version)').innerText()) && !(await chips.first().evaluate((e) => e.classList.contains('elegido'))), 'el segundo toque no lo quita');
  // Dentro del selector, los mismos probables (diez), estables y con tope.
  await pagina.locator('.side.bans .slot.empty').first().click(); await pagina.waitForTimeout(400);
  const sugeridos = pagina.locator('.sheet-sugeridos .chip');
  const a = await sugeridos.allTextContents();
  eq(a.length, 10, `no hay diez chips sugeridos en la hoja (${a.length})`);
  await sugeridos.first().click(); await pagina.waitForTimeout(300);
  const d = await sugeridos.allTextContents();
  ok(d[0] === a[0] && await sugeridos.first().getAttribute('aria-pressed') === 'true', 'en la hoja el tocado no se queda el primero, marcado');
  ok(d.length === a.length + 1 && !a.includes(d.at(-1)), `en la hoja el siguiente no entra al final (${d.length})`);
  ok(await pagina.locator('.sheet').evaluate((e) => e.contains(document.activeElement)), 'el foco no está dentro de la hoja');
  for (let i = 1; i < 10; i++) { await sugeridos.nth(i).click(); await pagina.waitForTimeout(80); }
  eq(await pagina.locator('.sheet-sugeridos .chip[aria-pressed=true]').count(), 10, 'no hay diez marcados');
  const libres = await pagina.locator('.sheet-sugeridos .chip:not([aria-pressed=true])').count();
  const deshabilitados = await pagina.locator('.sheet-sugeridos .chip:not([aria-pressed=true]):disabled').count();
  eq(libres, deshabilitados, `los sin marcar no están deshabilitados con el tope lleno (${deshabilitados}/${libres})`);
  await pagina.locator('.sheet .close').first().click(); await pagina.waitForTimeout(300);
  eq(await pagina.locator('.side.bans .slot:not(.empty)').count(), 10, 'no hay diez baneos en el draft');
  // Con los diez marcados no queda candidato que enseñar: solo los tachados, que se tocan para quitarlos.
  eq(await pagina.locator('.proximos .chip:not(.elegido)').count(), 0, 'con diez baneos siguen saliendo candidatos sin marcar');
  ok(await pagina.evaluate(() => document.activeElement?.closest('.side.bans') != null || document.activeElement === document.body), 'al cerrar el foco no vuelve al hueco que la abrió');
  await contexto.close();
});

test('la fase de baneos y el pie dicen de qué rango salen los números (la guarda de rango, no «tu rango»)', async () => {
  // Tras un reinicio de temporada la fuerza, el pick y el ban salen de
  // Mítico (ventana.js, elegirRango) y hasta 3.14.0 la fase de baneos decía
  // «por tasa de ban en tu rango» y el pie «glory · 7 días». Se compara con
  // la decisión del motor sobre los MISMOS datos servidos, sea cual sea hoy.
  const ETIQUETA = { epic: 'Epic', legend: 'Legend', mythic: 'Mythic', honor: 'Honor', glory: 'Glory' };
  const { datos } = await datosServidos();
  const usado = ETIQUETA[datos.meta.fuerza.rango];
  const { contexto, pagina, errores } = await con({ enemies: [], allies: [], bans: [], enemyRoam: null, fase: 'baneos' });
  ok(!/tu rango|your rank/i.test(await pagina.locator('.app').innerText()), 'la fase de baneos sigue diciendo «tu rango»');
  ok((await pagina.locator('.proximos .side-label').textContent()).includes(usado), `el siguiente baneo no dice que la tasa es de ${usado}`);
  const fuertes = (await pagina.locator('.bans-suggested .inferred').allTextContents()).filter((x) => /^gana el/.test(x));
  ok(fuertes.length > 0, 'con el draft vacío ningún baneo sugerido dice cuánto gana');
  ok(fuertes.every((x) => x.endsWith(`en ${usado}`)), `los baneos sugeridos no dicen de qué rango es el winrate: ${fuertes[0]}`);
  await pagina.locator('footer.pie').click(); await pagina.waitForTimeout(200);
  const detalle = await pagina.locator('.pie-detalle').innerText();
  ok(detalle.includes(usado) && detalle.includes(`${datos.meta.ventana.dias} días`), `el pie no dice de dónde salen los winrates (${usado}, ${datos.meta.ventana.dias} días): ${detalle.split('\n').find((l) => /Rango/.test(l))}`);
  ok(!errores.length, `errores de página: ${errores.join(' | ')}`);
  await contexto.close();
});

test('«Merece la pena banear» marca a los de tu plan A·B·C, con su letra, y solo a ellos', async () => {
  // Con los datos del 26 de septiembre de 2026, en roam dos de los cinco
  // baneos sugeridos eran tu plan A y tu plan B: banearlos es quitártelos.
  // Se compara con el motor sobre los MISMOS datos, no con nombres de hoy.
  const { motor, datos } = await datosServidos();
  const sugeridos = motor.baneosSugeridos(datos, {}).map((b) => b.heroe.name);
  for (const linea of ['roam', 'exp']) {
    const plan = motor.planDePicks(datos, { linea }).map((x) => x.heroe.name);
    const esperado = sugeridos.filter((n) => plan.includes(n)).map((n) => `${n}:${String.fromCharCode(65 + plan.indexOf(n))}`).sort();
    const { contexto, pagina } = await paginaCon(navegador, url, { almacen: { 'roam-picker:linea': linea, 'roam-picker:draft': { enemies: [], allies: [], bans: [], enemyRoam: null, fase: 'baneos' } } });
    const filas = await pagina.locator('.bans-suggested .ban-row').evaluateAll((els) => els.map((e) => ({
      nombre: e.querySelector('span')?.firstChild?.textContent?.trim(),
      plan: e.querySelector('.ban-plan')?.textContent?.trim() ?? null,
    })));
    const visto = filas.filter((f) => f.plan).map((f) => `${f.nombre}:${f.plan.slice(-1)}`).sort();
    eq(JSON.stringify(visto), JSON.stringify(esperado), `${linea}: los baneos sugeridos no marcan tu plan (esperado ${esperado}, visto ${visto})`);
    await contexto.close();
  }
});

test('plurales, sin frases crudas, la probabilidad en la tarjeta y el consejo después del nº1', async () => {
  const { contexto, pagina } = await con({ enemies: ['Layla'], allies: ['Chou', 'Miya', 'Kagura'], bans: [], enemyRoam: null, fase: 'picks' });
  // La tier de mlbb.gg en la tarjeta: una letra al lado del winrate, nunca una
  // clave cruda. Con los datos publicados (3.3.0) la traen los 133 heroes.
  // Pero caduca (TIERS_CADUCAN_DIAS): si la tier list servida ya es vieja, la
  // tarjeta NO la enseña. Se decide con el reloj de hoy, como la app (4.0.10).
  const { readFile } = await import('node:fs/promises');
  const { TIERS_CADUCAN_DIAS } = await import('../../src/motor/draft.js');
  const metaServido = JSON.parse(await readFile(new URL('../../dist/data/roam-meta.json', import.meta.url), 'utf8'));
  await pagina.locator('.pick .pick-score').first().waitFor({ timeout: 5000 });
  // La cuenta va aquí a mano, no con tiersVigentes: si la caducidad se rompe,
  // la prueba no puede heredar el fallo.
  const edadDias = (Date.now() - Date.parse(metaServido.tiers?.fecha ?? '')) / 86400000;
  if (edadDias <= TIERS_CADUCAN_DIAS) {
    await pagina.locator('.pick .pick-tier').first().waitFor({ timeout: 5000 });
    const tier = await pagina.locator('.pick .pick-tier').first().innerText();
    ok(/^(SS|S|A|B|C|D) en mlbb\.gg$/.test(tier), `la tier de la tarjeta sale rara: «${tier}»`);
  } else {
    eq(await pagina.locator('.pick .pick-tier').count(), 0, 'la tier list de mlbb.gg está caducada y la tarjeta aún la enseña');
  }
  const txt = await pagina.locator('.results').innerText();
  ok(!/1 líneas/i.test(txt) && /1 línea abierta/i.test(txt), 'con una línea abierta no dice «1 línea abierta»');
  const an = await pagina.locator('.analisis').innerText().catch(() => '');
  ok(!/^(tu equipo no tiene|te falta|no hay primera)/mi.test(an), `frase cruda de necesidad en el análisis: ${an.replace(/\n/g, ' | ').slice(0, 160)}`);
  eq(await pagina.locator('.estimacion').count(), 0, 'hay un bloque aparte de estimación: la probabilidad va en la tarjeta');
  const pct = await pagina.locator('.pick .pick-score').first().textContent();
  ok(/^\d{2}%$/.test(pct.trim()), `la tarjeta no enseña la probabilidad en %: ${pct}`);
  ok(await pagina.locator('.equipo').count() === 1 && await pagina.locator('.pick').first().evaluate((e) => e.nextElementSibling?.classList.contains('equipo')), 'el consejo para los compañeros no va justo después del nº1');
  await contexto.close();
});

test('el botón Cerrar del diagnóstico cabe en 360px aunque haya botón de compartir', async () => {
  const contexto = await navegador.newContext({ viewport: { width: 360, height: 640 }, locale: 'es-ES' });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => { navigator.share = async () => {}; localStorage.setItem('roam-picker:linea', JSON.stringify('roam')); localStorage.setItem('roam-picker:draft', JSON.stringify({ enemies: ['Layla'], allies: [], bans: [], enemyRoam: null, fase: 'picks' })); });
  await pagina.goto(url, { waitUntil: 'networkidle' }); await pagina.waitForTimeout(600);
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  await pagina.getByRole('button', { name: 'Diagnóstico' }).click(); await pagina.waitForTimeout(2000);
  const derecha = await pagina.locator('[role=dialog] .close', { hasText: 'Cerrar' }).evaluate((e) => e.getBoundingClientRect().right);
  ok(derecha <= 360, `Cerrar del diagnóstico fuera de la pantalla (right=${Math.round(derecha)})`);
  await contexto.close();
});

test('Copiar del diagnóstico sin portapapeles selecciona el texto y lo dice (3.60.4)', async () => {
  const contexto = await navegador.newContext({ viewport: { width: 360, height: 640 }, locale: 'es-ES' });
  const pagina = await contexto.newPage();
  // Sin permiso de portapapeles y sin el camino viejo: lo de un Chrome de Android sin permiso.
  await pagina.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('sin permiso')) } });
    document.execCommand = () => false;
    localStorage.setItem('roam-picker:linea', JSON.stringify('roam'));
    localStorage.setItem('roam-picker:draft', JSON.stringify({ enemies: ['Layla'], allies: [], bans: [], enemyRoam: null, fase: 'picks' }));
  });
  await pagina.goto(url, { waitUntil: 'networkidle' }); await pagina.waitForTimeout(600);
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  await pagina.getByRole('button', { name: 'Diagnóstico' }).click(); await pagina.waitForTimeout(2000);
  await pagina.locator('[role=dialog] .close', { hasText: 'Copiar' }).click(); await pagina.waitForTimeout(300);
  ok(/mantén pulsado/.test(await pagina.locator('[role=dialog] .sheet-head').innerText()), 'sin portapapeles el botón no dice que hay que copiar a mano');
  ok((await pagina.evaluate(() => window.getSelection().toString().length)) > 500, 'sin portapapeles no se selecciona el informe');
  await contexto.close();
});

test('si la caché da los datos de la visita anterior, a los pocos segundos se usan los nuevos (3.60.5)', async () => {
  // Lo que hace el service worker (StaleWhileRevalidate): la primera vez, lo
  // de antes; la siguiente, lo que bajó mientras tanto.
  let veces = 0;
  const { contexto, pagina, errores } = await paginaCon(navegador, url, {
    sinServiceWorker: true,
    almacen: { 'roam-picker:linea': 'roam', 'roam-picker:draft': { enemies: ['Layla'], allies: [], bans: [], enemyRoam: null, fase: 'picks' } },
    antes: (p) => p.route('**/data/roam-meta.json', async (ruta) => {
      const r = await ruta.fetch(); const m = await r.json();
      veces += 1;
      const fecha = new Date(Date.now() - (veces === 1 ? 100 : 0) * 3.6e6).toISOString();
      await ruta.fulfill({ response: r, json: { ...m, generatedAt: fecha, relaciones: { ...m.relaciones, descargada: fecha } } });
    }),
  });
  try {
    eq((await pagina.locator('.freshness').first().innerText()).trim(), '100h', 'la primera respuesta no es la vieja: la prueba no mide nada');
    await pagina.waitForTimeout(6500);
    ok(veces >= 2, 'no se vuelven a pedir los datos');
    eq((await pagina.locator('.freshness').first().innerText()).trim(), '0h', 'los datos nuevos que llegan después no se usan');
    ok(!errores.length, `errores de página: ${errores}`);
  } finally { await contexto.close(); }
});

test('un nombre guardado que ya no existe se limpia, y el rival fantasma se desmarca', async () => {
  const { contexto, pagina, errores } = await con({ enemies: ['Layla', 'NoExiste', 'Fanny'], allies: ['Chou', 'Fantasma'], bans: ['Hirara', 'Nadie'], enemyRoam: 'NoExiste', fase: 'picks' });
  await pagina.waitForTimeout(800);
  const d = await pagina.evaluate(() => JSON.parse(localStorage.getItem('roam-picker:draft')));
  ok(d.enemies.length === 2 && d.allies.length === 1 && d.bans.length === 1, `los nombres que no resuelven siguen en el draft (${d.enemies.length}/${d.allies.length}/${d.bans.length})`);
  ok(d.enemyRoam == null, 'el rival marcado que ya no está sigue marcado');
  eq(await pagina.locator('.side.enemy .slot.empty').count(), 3, 'no quedan tres huecos enemigos');
  ok(!errores.length, `errores: ${errores}`);
  await contexto.close();
});

test('tocar un héroe en Meta abre su ficha, y tocar otro de sus listas abre la del otro (3.67.0)', async () => {
  const { contexto, pagina, errores } = await con(PICKS);
  await abrirAjustes(pagina);
  await pagina.locator('.more .tools .reset').last().click(); await pagina.waitForTimeout(300);
  const primero = pagina.locator('.meta-ficha').first();
  const nombre = (await primero.textContent()).trim();
  await primero.click(); await pagina.waitForTimeout(300);
  const ficha = pagina.locator('[role=dialog]');
  ok((await ficha.innerText()).includes(nombre), `no se abre la ficha de ${nombre}`);
  // Los títulos van en mayúsculas por CSS: innerText da lo que se ve.
  for (const titulo of ['Le gana a', 'Le ganan', 'Combina mejor con', 'Combina peor con']) ok((await ficha.innerText()).toLowerCase().includes(titulo.toLowerCase()), `la ficha no tiene «${titulo}»`);
  eq(await ficha.locator('.ficha-otro').count(), 20, 'la ficha no lleva cinco en cada lista');
  ok(/Winrate \d+,\d% · pick/.test(await ficha.innerText()), 'la ficha no dice el winrate (con coma decimal)');
  const otro = ficha.locator('.ficha-otro .meta-nombre').first();
  const nombreOtro = (await otro.textContent()).trim();
  await ficha.locator('.ficha-otro').first().click(); await pagina.waitForTimeout(300);
  eq((await pagina.locator('[role=dialog] .sheet-head strong').first().textContent())?.trim(), nombreOtro, `tocar ${nombreOtro} no abre su ficha`);
  await pagina.keyboard.press('Escape'); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 0, 'Escape no cierra la ficha');
  ok(!errores.length, `errores: ${errores}`);
  await contexto.close();
});

test('los tocados por el parche llevan su marca en la tarjeta y en la ficha durante la semana, y luego nada (3.102.0)', async () => {
  // Las fechas van relativas a hoy: la semilla del 11 de noviembre de 2026 caduca sola y la prueba no puede depender de ella.
  const diasAtras = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const conTocados = (fecha) => (p) => p.route('**/data/roam-meta.json', async (ruta) => {
    const r = await ruta.fetch(); const m = await r.json();
    await ruta.fulfill({ response: r, json: { ...m, tocados: Object.fromEntries(m.heroes.map((h) => [h.name, fecha])) } });
  });
  const abrir = (fecha) => paginaCon(navegador, url, { sinServiceWorker: true, almacen: { ...LINEA, 'roam-picker:draft': PICKS }, antes: conTocados(fecha) });
  let { contexto, pagina, errores } = await abrir(diasAtras(2));
  try {
    await pagina.locator('.pick').first().waitFor({ timeout: 10000 });
    eq((await pagina.locator('.pick').first().locator('.pick-parche').innerText()).trim(), 'Parche: hace 2 d', 'la nº1 tocada por el parche no lo dice');
    ok(/mezcla días de antes/.test(await pagina.locator('.pick .pick-parche').first().getAttribute('title')), 'la marca no explica por qué');
    // En la ficha, la frase entera.
    await abrirAjustes(pagina);
    await pagina.locator('.more .tools .reset').last().click(); await pagina.waitForTimeout(300);
    await pagina.locator('.meta-ficha').first().click(); await pagina.waitForTimeout(300);
    ok(/Lo tocó el parche del \d+\/\d+ \(hace 2 d\).*en 5 d serán todos de después/.test(await pagina.locator('[role=dialog]').innerText()), 'la ficha no dice que lo tocó el parche');
    ok(!errores.length, `errores: ${errores}`);
  } finally { await contexto.close(); }
  // Pasada la semana (la ventana de los datos), ni marca ni frase.
  ({ contexto, pagina, errores } = await abrir(diasAtras(8)));
  try {
    await pagina.locator('.pick').first().waitFor({ timeout: 10000 });
    eq(await pagina.locator('.pick-parche').count(), 0, 'la marca sigue pasada la semana');
    ok(!errores.length, `errores: ${errores}`);
  } finally { await contexto.close(); }
});

test('la hoja Meta enseña la tier list por línea, con la tuya primero, y se cierra con Escape', async () => {
  const { contexto, pagina, errores } = await con(PICKS);
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  // El botón Meta va el ÚLTIMO de la fila a propósito: los de antes se abren por posición.
  await pagina.locator('.more .tools .reset').last().click(); await pagina.waitForTimeout(400);
  eq(await pagina.locator('[role=dialog]').count(), 1, 'no se abre la hoja Meta');
  const titulos = await pagina.locator('[role=dialog] .meta-titulo').allInnerTexts();
  eq(titulos.length, 5, `no salen las cinco líneas: ${titulos.join(' · ')}`);
  // innerText devuelve lo que se VE, y el CSS lo pone en mayúsculas.
  eq(titulos[0].toLowerCase(), 'roam', `tu línea no va la primera: ${titulos[0]}`);
  const filas = await pagina.locator('[role=dialog] .meta-fila').count();
  ok(filas >= 5 * 5, `salen ${filas} filas en total: la lista viene vacía`);
  // El nº1 de tu línea es el que más winrate tiene DE VERDAD en los datos
  // servidos: la hoja ordena por el mismo término que las tarjetas.
  const primero = await pagina.locator('[role=dialog] .meta-fila.top .meta-nombre').first().innerText();
  const wr = await pagina.locator('[role=dialog] .meta-fila.top .meta-wr').first().innerText();
  ok(primero.length > 1 && /^\d{2}\.\d%$/.test(wr), `el nº1 sale raro: «${primero}» «${wr}»`);
  // Nada en crudo ni en otro idioma.
  const texto = await pagina.locator('[role=dialog]').innerText();
  ok(!/meta\.[a-z]/.test(texto), 'sale una clave de texto cruda');
  // El aviso de «la fuerza sale de otro rango» sale EXACTAMENTE cuando el
  // motor lo decide con los datos servidos (tras un reinicio de temporada
  // sí, con Gloria llena no): se compara con prepararDatos, no con el día.
  const fuerza = await decisionDeRango();
  eq(await pagina.locator('[role=dialog] .nota.mal:not(.nota-relaciones)').count(), fuerza.rango === fuerza.pedido ? 0 : 1, `la hoja no cuenta de qué rango sale la fuerza (${fuerza.pedido} → ${fuerza.rango})`);
  // Y lo mismo con cruces y parejas (3.35.0): lo decide la ingesta y va en
  // `relaciones` de los datos servidos.
  const rel = (await datosServidos()).datos.meta.relaciones;
  eq(await pagina.locator('[role=dialog] .nota-relaciones').count(), rel?.rango && rel.rango !== rel.pedido ? 1 : 0, `la hoja no cuenta de qué rango salen los cruces (${JSON.stringify(rel)})`);
  // El winrate por línea (3.12.0): el nº1 de roam lleva el SUYO en roam, el que da el motor con los datos servidos.
  const { motor, datos } = await datosServidos();
  const esperado = motor.winrateEnLinea(datos, datos.porNombre.get(primero) ?? { name: primero }, 'roam');
  const enFila = await pagina.locator('[role=dialog] .meta-fila.top .meta-wrlinea').first().innerText().catch(() => '');
  if (esperado != null) ok(enFila.includes(`${(esperado * 100).toFixed(1).replace(".", ",")}%`) && /roam/i.test(enFila), `la fila de ${primero} no enseña su winrate en roam (${(esperado * 100).toFixed(1)}%): «${enFila}»`);
  else eq(enFila, '', `enseña un winrate en roam que el motor no tiene: «${enFila}»`);
  // Quién sube y quién baja (3.50.0): las fichas de tu línea son las que da
  // el motor con los datos servidos, en su orden, y sin claves crudas.
  const mov = motor.movimientosDelMeta(datos, { linea: 'roam' });
  if (mov.estado !== 'sinOtro') {
    eq(await pagina.locator('[role=dialog] .meta-semana').count(), 1, 'no sale «Esta semana»');
    const fichas = await pagina.locator('[role=dialog] .meta-semana .meta-mov-item.sube').allInnerTexts();
    eq(fichas.map((f) => f.replace(/ [+−][\d.]+$/, '')).join(), mov.suben.slice(0, 6).map((f) => f.heroe).join(), `las que suben no son las del motor: ${fichas}`);
    const bajan = await pagina.locator('[role=dialog] .meta-semana .meta-mov-item.baja').allInnerTexts();
    eq(bajan.map((f) => f.replace(/ [+−][\d.]+$/, '')).join(), mov.bajan.slice(0, 6).map((f) => f.heroe).join(), `las que bajan no son las del motor: ${bajan}`);
  }
  // Y en TODAS las filas de las cinco líneas, el de SU sección: con 60 filas
  // salen héroes de varias líneas, que es donde se ve si se cruzan.
  const secciones = pagina.locator('[role=dialog] .meta-linea');
  // Los títulos que pinta la app en español (innerText los da en mayúsculas).
  const DE_TITULO = { roam: 'roam', jungla: 'jungle', mid: 'mid', gold: 'gold', exp: 'exp' };
  const LINEAS = Object.values(DE_TITULO); let comprobadas = 0; let multi = 0;
  for (let sec = 0; sec < await secciones.count(); sec++) {
    const l = DE_TITULO[(await secciones.nth(sec).locator('.meta-titulo').innerText()).trim().toLowerCase()];
    ok(l, 'una sección de Meta con un título de línea que no se reconoce');
    const filasL = secciones.nth(sec).locator('.meta-fila');
    for (let i = 0; i < await filasL.count(); i++) {
      const nombre = await filasL.nth(i).locator('.meta-nombre').innerText();
      const heroe = datos.porNombre.get(nombre) ?? { name: nombre };
      const v = motor.winrateEnLinea(datos, heroe, l);
      const txt = await filasL.nth(i).locator('.meta-wrlinea').innerText().catch(() => '');
      if (v == null) { eq(txt, '', `${nombre} en ${l}: enseña «${txt}» sin dato`); continue; }
      comprobadas += 1;
      if (LINEAS.filter((x) => motor.winrateEnLinea(datos, heroe, x) != null).length > 1) multi += 1;
      ok(txt.includes(`${(v * 100).toFixed(1).replace(".", ",")}%`), `${nombre} en ${l}: esperaba ${(v * 100).toFixed(1)}%, sale «${txt}»`);
    }
  }
  ok(comprobadas >= 30, `solo ${comprobadas} filas con winrate por línea comprobadas`);
  ok(multi >= 3, `solo ${multi} filas de héroes con varias líneas: la prueba no distinguiría una línea de otra`);
  await pagina.keyboard.press('Escape'); await pagina.waitForTimeout(300);
  eq(await pagina.locator('[role=dialog]').count(), 0, 'Escape no cierra Meta');
  ok(!errores.length, `errores: ${errores}`);
  await contexto.close();
});

test('el pie se abre con teclado, la cabecera dice la línea y el foco vuelve al botón que abrió la hoja', async () => {
  const { contexto, pagina } = await con(PICKS);
  const pie = pagina.locator('footer.pie');
  ok(await pie.getAttribute('role') === 'button' && await pie.getAttribute('aria-expanded') === 'false', 'el pie no es un botón cerrado');
  await pie.focus(); await pagina.keyboard.press('Enter'); await pagina.waitForTimeout(200);
  eq(await pie.getAttribute('aria-expanded'), 'true', 'Enter no abre el pie');
  const html = (await pagina.content()).replace(/<script[\s\S]*?<\/script>/g, '');
  ok(!/\bMD\b|\bPD\b/.test(html), '«MD»/«PD» a pelo en español');
  eq((await pagina.locator('h1').first().textContent()).trim(), 'Roam', 'la cabecera no dice la línea');
  await pagina.locator('.more summary').click(); await pagina.waitForTimeout(200);
  const boton = pagina.locator('.more .tools .reset').nth(0);
  await boton.focus(); await pagina.keyboard.press('Enter'); await pagina.waitForTimeout(300);
  ok(await pagina.locator('[role=dialog]').count() === 1 && await pagina.locator('[role=dialog]').evaluate((e) => e.contains(document.activeElement)), 'Maestría no se abre con teclado con el foco dentro');
  await pagina.locator('[role=dialog] .close').first().click(); await pagina.waitForTimeout(300);
  ok(await boton.evaluate((e) => e === document.activeElement), 'al cerrar, el foco no vuelve al botón que abrió la hoja');
  await contexto.close();
});

test('la tarjeta enseña el winrate del héroe EN TU LÍNEA, el mismo que da el motor, y no en otra', async () => {
  // En exp: es la línea con más héroes que juegan también otra (42 en el pool).
  const { contexto, pagina, errores } = await paginaCon(navegador, url, { almacen: { 'roam-picker:linea': 'exp', 'roam-picker:draft': PICKS } });
  const { motor, datos } = await datosServidos();
  const tarjetas = pagina.locator('.pick');
  const n = await tarjetas.count();
  ok(n >= 3, 'no hay tarjetas');
  let vistos = 0;
  for (let i = 0; i < Math.min(n, 8); i++) {
    const nombre = await tarjetas.nth(i).getAttribute('data-heroe');
    const esperado = motor.winrateEnLinea(datos, datos.porNombre.get(nombre), 'exp');
    const texto = await tarjetas.nth(i).locator('.pick-wrlinea').innerText().catch(() => null);
    if (esperado == null) { eq(texto, null, `${nombre} enseña un winrate en exp que el motor no tiene`); continue; }
    vistos += 1;
    ok(texto && texto.includes(`${(esperado * 100).toFixed(1).replace(".", ",")}%`) && /exp/i.test(texto), `${nombre}: esperaba exp ${(esperado * 100).toFixed(1)}%, sale «${texto}»`);
  }
  ok(vistos >= 3, `solo ${vistos} de las ocho primeras tarjetas llevan el winrate en exp: el dato no llega`);
  ok(!errores.length, `errores: ${errores}`);
  await contexto.close();
});
