/**
 * La ingesta, por partes: la lectura de las respuestas (ids, counters, rol y
 * línea hondos), el aflojado ante un 422, las fusiones con lo guardado y el
 * guardado compacto del JSON. La corrida ENTERA contra una API simulada está
 * en `ingesta-simulada.test.mjs`.
 */
import { createServer } from 'node:http';
import { test, ok, eq } from '../ayuda.mjs';
import { contarEtiquetas, leerFicha, extraerLineas, extraerRol, extraerHabilidades, recogerCurva, TRAMOS_CURVA, huellaTexto, huellaDeHabilidades, extraerCara, urlOriginal, HONDURA } from '../../scripts/ingesta/extraccion.mjs';
import { pedirEstadisticas } from '../../scripts/ingesta/peticiones.mjs';
import { TRAMOS } from '../../src/motor/fases.js';
import { callRoute, request } from '../../scripts/ingesta/descarga.mjs';
import { crearContexto, leerOpciones, parseArgs } from '../../scripts/ingesta/contexto.mjs';
import { idPrincipal, esIdDeHeroe, recogerPares, relationMap, pick } from '../../scripts/ingesta/relaciones.mjs';
import { serializar } from '../../scripts/ingesta/salida.mjs';
import { kitsRehechos, fundirPorHeroeYLinea, relacionesDeLaCorrida, anotarHistoria, fundirEquipo, anotarParche, PARCHE_MAX_PROPORCION, sinCamposMuertos } from '../../scripts/ingesta/fusion.mjs';

test('el rol y la línea se leen aunque vengan hondos en la respuesta', () => {
  // Forma REAL de la API: el titulo de la linea vive en el nivel 8. El limite de
  // profundidad estaba en 6, asi que los 133 heroes salian sin rol y sin linea
  // sin que nada fallara: los que no estan en el catalogo se quedaban con CERO
  // tags, y la deteccion del roamer enemigo perdia su senal principal.
  const fila = {
    data: {
      hero: {
        data: {
          name: 'Marcel',
          roadsort: [{ data: { road_sort_title: 'Roam', road_sort_icon: 'https://x/y.svg' } }, ''],
          sortid: [{ data: { sort_title: 'support' } }, ''],
        },
      },
    },
  };
  ok(extraerLineas(fila).includes('roam'), `no encuentra la linea: [${extraerLineas(fila)}]`);
  ok(extraerRol(fila) === 'support', `no encuentra el rol: "${extraerRol(fila)}"`);

  // Y no se inventa nada donde no lo hay.
  ok(extraerRol({ data: { hero: { data: { name: 'Gold Lane Guy' } } } }) === '',
    'saca un rol de donde no hay');
});

test('el id del héroe no se confunde con el id del canal', () => {
  // Caso real: main_hero_channel.id vale 2678829 y aparece ANTES que
  // main_heroid en la respuesta. La API rechazaba con 422 diciendo que el
  // identificador debe ser <= 133, y se perdían los 34 counters.
  const registro = {
    _id: 'x',
    data: {
      main_hero: { data: { name: 'Atlas' } },
      main_hero_channel: { id: 2678829 },
      main_heroid: 93,
      sub_hero: [{ hero_channel: { id: 2678756 }, heroid: 20, increase_win_rate: 0.041 }],
    },
  };

  ok(idPrincipal(registro) === 93, `esperaba 93, salió ${idPrincipal(registro)}`);
  ok(idPrincipal({ name: 'Atlas', hero_id: 93 }) === 93, 'falla con el formato plano');
  ok(idPrincipal({ data: { main_hero_channel: { id: 2678829 } } }) === null,
    'acepta un id de canal como si fuera de héroe');
  ok(!esIdDeHeroe(2678829) && esIdDeHeroe(93), 'el rango válido de ids está mal');
});

test('un 422 se reintenta con menos parámetros en vez de perderlo todo', async () => {
  const peticiones = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    peticiones.push(u.search);
    res.setHeader('content-type', 'application/json');
    // Imita a la API real: rechaza el parámetro days con error de validación.
    if (u.searchParams.has('days')) {
      res.statusCode = 422;
      return res.end(JSON.stringify({ code: 'VALIDATION_ERROR', details: [{ loc: ['query', 'days'] }] }));
    }
    return res.end(JSON.stringify({ code: 0, data: { records: [{ data: { main_heroid: 93 } }] } }));
  });
  // Puerto libre: con el 8815 fijo, dos suites a la vez (o una que murió sin
  // cerrar) daban EADDRINUSE y tumbaban la corrida entera.
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const puerto422 = srv.address().port;

  try {
    const ruta = {
      template: `http://127.0.0.1:${puerto422}/api/heroes/{hero_identifier}/counters`,
      method: 'GET', params: ['rank', 'days'],
    };
    const { data } = await callRoute(ruta, { rank: 'glory', days: 7 }, 'Atlas');
    ok(peticiones.length === 2, `esperaba 2 intentos, hubo ${peticiones.length}`);
    ok(data?.data?.records?.length, 'no recupera los datos tras el 422');
  } finally {
    srv.close();
  }
});

test('un 422 NO suelta el rango ni la línea, y la ventana de días que no llega se dice (3.40.0)', async () => {
  // Antes el último intento iba sin parámetros: si la API rechazaba el rango,
  // llegaban los datos de TODOS los rangos y se guardaban como de Gloria (o
  // las builds de otra línea), y la guarda de rango los veía idénticos.
  let rechaza = 'rank';
  const peticiones = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    peticiones.push(u.search);
    res.setHeader('content-type', 'application/json');
    if (u.searchParams.has(rechaza)) {
      res.statusCode = 422;
      return res.end(JSON.stringify({ details: [{ loc: ['query', rechaza] }] }));
    }
    return res.end(JSON.stringify({ code: 0, data: { records: [{ data: { main_heroid: 93, main_hero: { data: { name: 'Atlas' } }, main_hero_win_rate: 0.5 } }] } }));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const ruta = (params) => ({ template: `${base}/api/heroes/{hero_identifier}/x`, method: 'GET', params });
    let error = null;
    try { await callRoute(ruta(['rank', 'days', 'size']), { rank: 'glory', days: 7, size: 20 }, 'Atlas'); } catch (e) { error = e; }
    ok(error?.status === 422, `sin el rango que se pidió devuelve datos: ${peticiones.join(' | ')}`);
    ok(peticiones.every((q) => /rank=glory/.test(q)), `alguna petición fue sin rango: ${peticiones.join(' | ')}`);
    rechaza = 'lane'; peticiones.length = 0; error = null;
    try { await callRoute(ruta(['lane', 'rank', 'size']), { lane: 'roam', rank: 'glory', size: 20 }, 'Atlas'); } catch (e) { error = e; }
    ok(error?.status === 422 && peticiones.every((q) => /lane=roam/.test(q)), `sin la línea que se pidió devuelve datos: ${peticiones.join(' | ')}`);
    // Lo que se suelta va con la respuesta.
    rechaza = 'days';
    const r = await callRoute(ruta(['rank', 'days', 'size']), { rank: 'glory', days: 7, size: 20 }, 'Atlas');
    eq([...r.sin].sort().join(), 'days,size', 'no dice qué parámetros soltó');
    // Y la ventana corta que la API no acepta falla en vez de llegar como la de siempre.
    const ctx = crearContexto(leerOpciones(['--pausa', '0'], {}));
    ctx.rutas = { rank: { template: `${base}/api/heroes/rank`, method: 'GET', params: ['days', 'rank', 'size', 'index'] } };
    error = null;
    try { await pedirEstadisticas(ctx, 'glory', 3); } catch (e) { error = e; }
    ok(/days=3/.test(error?.message ?? ''), `la de 3 días llega con la ventana por defecto: ${error?.message}`);
    ok(Object.keys(await pedirEstadisticas(ctx, 'glory')).includes('Atlas'), 'la de siempre deja de leerse cuando la API no acepta days');
  } finally {
    srv.close();
  }
});

test('la ingesta no llama nunca a una ruta de la cuenta (3.40.0)', async () => {
  for (const camino of ['/api/user/heroes', '/api/users/1', '/api/me', '/api/auth/token', '/api/account/x', '/api/login']) {
    let error = null;
    try { await request(`http://127.0.0.1:9${camino}`, 'GET'); } catch (e) { error = e; }
    ok(/ruta prohibida/.test(error?.message ?? ''), `${camino} no se para antes de salir a la red: ${error?.message}`);
  }
  for (const camino of ['/api/academy/meta/version', '/api/heroes/rank', '/api/heroes/{id}/compatibility']) {
    ok(!/\/(user|users|account|auth|login|oauth|session|me)(\/|$)/i.test(camino), `${camino} se tomaría por de la cuenta`);
  }
});

test('se leen los counters con la forma real que devuelve la API', () => {
  // Respuesta REAL capturada con el diagnóstico en el móvil. Los rivales vienen
  // identificados solo por heroid, sin nombre: solo traen la URL de su icono.
  const real = {
    code: 0, message: 'OK',
    data: { records: [{
      _createdAt: 1724837698334, _id: '66ceef43af5771f18c501376', _updatedAt: 1788014700432,
      data: {
        bigrank: '7', camp_type: '0',
        main_hero: { data: { head: 'https://x/a.png', name: 'Atlas' } },
        main_hero_appearance_rate: 0.008016, main_hero_ban_rate: 0.140859,
        main_hero_win_rate: 0.538425, main_heroid: 93,
        sub_hero: [
          { hero: { data: { head: 'https://x/b.png' } }, hero_win_rate: 0.55588,
            heroid: 20, increase_win_rate: 0.041158, min_win_rate10_12: 0.543624 },
          { hero: { data: { head: 'https://x/c.png' } }, hero_win_rate: 0.47,
            heroid: 17, increase_win_rate: -0.028 },
        ],
      },
    }] },
  };

  ok(pick(real, ['main_heroid']) === 93, 'no encuentra el id del héroe principal');

  const mapa = relationMap(recogerPares(real), new Map([[20, 'Franco'], [17, 'Fanny']]));
  ok(Math.abs(mapa.Franco - 0.541158) < 1e-6, `Franco mal leído: ${mapa.Franco}`);
  ok(Math.abs(mapa.Fanny - 0.472) < 1e-6, `Fanny mal leída: ${mapa.Fanny}`);
  ok(mapa.Franco > mapa.Fanny, 'el signo del delta está invertido');

  // Sin el mapa de ids no hay forma de nombrar a los rivales: debe quedar vacío
  // en vez de inventarse nombres.
  ok(!Object.keys(relationMap(recogerPares(real), new Map())).length,
    'nombra rivales sin tener su id');
});

test('el JSON de datos se guarda compacto y se vuelve a leer entero', () => {
  // Con MAS de cuatro decimales a proposito: con `/10000` los valores ya
  // venian redondeados y la asercion del redondeo no podia fallar (verificado
  // por mutacion: quitar el redondeo de `serializar` pasaba).
  const fila = (n) => Object.fromEntries(
    Array.from({ length: 132 }, (_, i) => [`H${i}`, 0.5 + ((n * 7 + i) % 100) / 1e6 + 1 / 3e7]));
  const datos = {
    generatedAt: '2026-01-01T00:00:00.000Z',
    heroes: [{ name: 'H0', lanes: ['roam'] }],
    counters: Object.fromEntries(Array.from({ length: 133 }, (_, i) => [`H${i}`, fila(i)])),
    synergies: Object.fromEntries(Array.from({ length: 133 }, (_, i) => [`H${i}`, fila(i)])),
  };

  const texto = serializar(datos);
  const vuelta = JSON.parse(texto);

  const pares = (m) => Object.values(m).reduce((n, f) => n + Object.keys(f).length, 0);
  eq(pares(vuelta.counters), pares(datos.counters), 'se pierden cruces al guardar');
  eq(pares(vuelta.synergies), pares(datos.synergies), 'se pierden sinergias al guardar');
  eq(vuelta.generatedAt, datos.generatedAt, 'se pierde algo fuera de las matrices');

  // La marca de sustitucion no puede quedarse en el fichero: la primera
  // version usaba un caracter de control y JSON.stringify lo escapaba, asi que
  // el fichero salia con basura donde iban los datos y seguia siendo JSON
  // valido.
  ok(!texto.includes('@@fila'), 'la marca interna se ha quedado en el fichero');
  ok(!/\\u0000/.test(texto), 'quedan caracteres de control escapados en el fichero');

  // Una linea por heroe, no una por numero: es lo que hace el diff legible
  // desde el movil. 133 + 133 filas y el resto de campos, no 35.000 lineas.
  ok(texto.split('\n').length < 1000,
    `el fichero se ha vuelto a partir en una linea por numero: ${texto.split('\n').length} lineas`);

  // Y redondeado: la quinta cifra de un winrate es ruido y ocupa. Se
  // comprueban TODAS las filas, no la primera: con un fixture de cuatro
  // decimales y un solo valor mirado, esta asercion no podia fallar (se
  // verifico por mutacion quitando el redondeo de `serializar`: pasaba).
  const decimales = [];
  for (const fila of Object.values(vuelta.counters)) {
    for (const v of Object.values(fila)) decimales.push(String(v).replace(/^-?0\./, '').length);
  }
  ok(decimales.length > 50, `solo ${decimales.length} cruces en la vuelta: el fixture no ejercita el redondeo`);
  ok(Math.max(...decimales) <= 4, `winrates sin redondear a cuatro decimales: hasta ${Math.max(...decimales)} cifras`);
});

test('las builds sobreviven al guardado compacto', () => {
  const datos = {
    generatedAt: '2026-01-01T00:00:00.000Z',
    counters: {},
    synergies: {},
    equipment: { 3009: { nombre: 'Hunter Strike' } },
    builds: {
      Paquito: {
        exp: [{ objetos: [3009, 2014, 3001], pickRate: 0.13, winRate: 0.5671, emblema: 'Assassin' }],
        jungle: [{ objetos: [3009], pickRate: 0.2, winRate: 0.51 }],
      },
    },
  };
  const vuelta = JSON.parse(serializar(datos));
  eq(vuelta.builds.Paquito.exp[0].objetos.length, 3, 'se pierden objetos al guardar');
  eq(vuelta.builds.Paquito.exp[0].emblema, 'Assassin', 'se pierde el emblema al guardar');
  eq(Object.keys(vuelta.builds.Paquito).length, 2, 'se pierde una linea al guardar');
  eq(vuelta.equipment['3009'].nombre, 'Hunter Strike', 'se pierde el catalogo de objetos');
});

test('los heroes con el kit rehecho se avisan, y una peticion caida no inventa un aviso', () => {
  // El catalogo guarda la huella del kit CON LA QUE se escribieron los tags a
  // mano. Si la API deja de dar esa huella, es que le han rehecho las
  // habilidades y los tags hablan de otro heroe.
  const catalogo = [
    { name: 'Akai', kit: 'fisico|Crowd Control,Guard' },
    { name: 'Nana', kit: 'magico|Burst,Poke' },
    { name: 'Marcel', kit: 'fisico|Crowd Control,Support' },
    // Uno sin huella: es un heroe que nadie ha revisado todavia.
    { name: 'Hirara' },
  ];
  const conKit = (name, tipo, esp) => ({
    name,
    damage: tipo === 'magico' ? { fisico: 0, magico: 3, verdadero: 0 } : { fisico: 3, magico: 0, verdadero: 0 },
    speciality: esp,
  });

  // Sin cambios, ni un aviso.
  eq(kitsRehechos([
    conKit('Akai', 'fisico', ['Guard', 'Crowd Control']),
    conKit('Nana', 'magico', ['Burst', 'Poke']),
  ], catalogo).length, 0, 'avisa de un kit que no ha cambiado');

  // A Nana le rehacen el kit: sale, y con el antes y el despues, que es lo
  // que hace falta para decidir si los tags siguen valiendo.
  const rehechos = kitsRehechos([
    conKit('Akai', 'fisico', ['Crowd Control', 'Guard']),
    conKit('Nana', 'magico', ['Burst', 'Guard']),
  ], catalogo);
  eq(rehechos.length, 1, 'no ve el kit rehecho de Nana');
  eq(rehechos[0].name, 'Nana');
  eq(rehechos[0].antes, 'magico|Burst,Poke');
  eq(rehechos[0].ahora, 'magico|Burst,Guard');

  // Una ficha que no llego se queda sin speciality y conserva la anterior: eso
  // NO es un rework, y avisarlo llenaria la incidencia de ruido cada vez que
  // la API se cae a medias. Es el mismo criterio que «conservo lo anterior».
  eq(kitsRehechos([{ name: 'Akai', damage: null, speciality: [] }], catalogo).length, 0,
    'una ficha caida se cuenta como kit rehecho');
  eq(kitsRehechos([{ name: 'Akai' }], catalogo).length, 0, 'un heroe sin ficha se cuenta como kit rehecho');

  // Y un heroe sin huella en el catalogo no se mira: ese caso lo cubre
  // `newHeroes`, que avisa de que no tiene tags propios.
  eq(kitsRehechos([conKit('Hirara', 'magico', ['Chase'])], catalogo).length, 0,
    'avisa de un heroe que aun no tiene huella escrita');

  // Un heroe que la API conoce y el catalogo no, tampoco: no hay tags que
  // revisar todavia.
  eq(kitsRehechos([conKit('Desconocido', 'fisico', ['Burst'])], catalogo).length, 0,
    'avisa de un heroe que no esta en el catalogo');
});

test('el winrate por línea se funde PAR A PAR: lo de hoy manda, lo que falla hoy se conserva, lo que ya no se juega se va', () => {
  // Hasta 3.14.0 la corrida nueva sustituía a la guardada ENTERA con que
  // trajera un solo par: una ruta a medias borraba el resto (el fallo que ya
  // costó filas de la matriz de cruces).
  const heroes = [{ name: 'A', lanes: ['exp', 'jungle'] }, { name: 'B', lanes: ['roam'] }, { name: 'C', lanes: ['mid'] }];
  const previo = { A: { exp: 0.5, jungle: 0.52, gold: 0.47 }, B: { roam: 0.49 }, Z: { mid: 0.5 } };
  const { valores, conservados } = fundirPorHeroeYLinea(previo, { A: { exp: 0.51 }, C: { mid: 0.53 } }, heroes);
  eq(JSON.stringify(valores), JSON.stringify({ A: { exp: 0.51, jungle: 0.52 }, B: { roam: 0.49 }, C: { mid: 0.53 } }), `fusión: ${JSON.stringify(valores)}`);
  eq(conservados, 2, 'no cuenta los pares conservados');
  // Sin nada guardado es lo descargado, tal cual.
  eq(JSON.stringify(fundirPorHeroeYLinea(undefined, { B: { roam: 0.49 } }, heroes).valores), JSON.stringify({ B: { roam: 0.49 } }));
});

test('el registro cuenta las etiquetas de habilidad como llegan, también si la API las renombra o las quita (4.0.11)', () => {
  const ficha = (...skilllist) => ({ data: { skill: [{ skilllist }] } });
  const cuenta = contarEtiquetas(ficha(
    { skillname: 'A', skilldesc: 'x', skilltag: [{ tagname: 'CC' }, { tagname: 'AOE' }] },
    { skillname: 'B', skilldesc: 'x', skilltag: [{ tagname: 'CC' }] },
  ));
  contarEtiquetas(ficha({ skillname: 'C', skilltag: [{ tagname: 'Control' }] }, { skillname: 'D', tags: ['CC'] }), cuenta);
  eq(JSON.stringify([cuenta.total, cuenta.nombres]), JSON.stringify([4, { CC: 2, AOE: 1, Control: 1, '(sin etiqueta)': 1 }]));
  ok(cuenta.muestra.includes('skillname,skilldesc,skilltag') && cuenta.muestra.includes('"tagname":"CC"'), cuenta.muestra);
  // Sin `skilltag`, la muestra enseña los campos que sí llegan: ahí se ve el nombre nuevo.
  const sin = contarEtiquetas(ficha({ skillname: 'D', tags: ['CC'] })).muestra;
  ok(sin.includes('skillname,tags') && sin.includes('no llega'), sin);
});

test('con todas las etiquetas vacías (la API desde el 17-12-2026) se conservan las habilidades; un rework las cambia (4.0.12)', () => {
  // La forma real del 22 de diciembre: las 626 habilidades con `skilltag: []`.
  const ficha = (skilltag) => ({ data: { skill: [{ skilllist: [
    { skillname: 'Pasiva', skilldesc: 'x', skilltag: [] },
    { skillname: 'Golpe', skilldesc: 'Stuns enemies.', skilltag },
    { skillname: 'Limpieza', skilldesc: 'Removes all debuffs.', skilltag: [] },
  ] }] } });
  ok(!('habilidades' in leerFicha(ficha([]), { conservar: true })), 'pisa lo guardado con lo que la API ya no dice');
  // Un héroe nuevo no tiene nada guardado: lo que diga el texto.
  eq(JSON.stringify(leerFicha(ficha([])).habilidades), JSON.stringify([{ n: 'Limpieza', e: ['limpia'] }]));
  // Con alguna etiqueta la ficha manda, aunque diga menos que la guardada.
  eq(JSON.stringify(leerFicha(ficha([{ tagname: 'Buff' }]), { conservar: true }).habilidades), JSON.stringify([{ n: 'Limpieza', e: ['limpia'] }]));
});

test('las habilidades: control, área, quitar controles (por etiqueta Y por texto) e intocable, una vez cada una', () => {
  // Las formas reales de la API (3 de octubre de 2026), recortadas.
  const tag = (...n) => n.map((tagname) => ({ tagid: 1, tagname, tagrgb: '0,0,0' }));
  const ficha = { data: { records: [{ data: { hero: { data: { skill: [
    { skilllist: [
      { skillname: 'Young Again', skilldesc: 'Upon death, Diggie reverses time and turns back to egg form.', skilltag: tag('Buff') },
      { skillname: 'Reverse Time', skilldesc: 'Diggie marks the target enemy hero and pulls them back.', skilltag: tag('CC', 'Damage') },
      { skillname: 'Time Journey', skilldesc: 'Diggie removes all debuffs on nearby allied heroes (including himself) and grants them a <font color="x">650</font> shield and Control Immunity for 2s.', skilltag: tag('CC Immune', 'Speed Up') },
      // Argus: la etiqueta no dice que limpia, el texto sí.
      { skillname: 'Eternal Evil', skilldesc: 'Argus removes all control effects, gains Death Immunity for 4s.', skilltag: tag('Death Immunity', 'Buff') },
      // Un héroe que se transforma repite la habilidad: una sola vez, con
      // lo que haga en cualquiera de sus formas.
      { skillname: 'Reverse Time', skilldesc: 'Again.', skilltag: tag('Invincible') },
      // «allies» sin quitar controles no es limpiar a los aliados.
      { skillname: 'Healing Wave', skilldesc: 'Heals nearby allies and stuns enemies.', skilltag: tag('CC', 'Heal') },
      // Faramis: «clear all debuffs» también es quitar controles.
      { skillname: 'Nether Realm', skilldesc: 'Allied heroes within clear all debuffs and gain Death Immunity.', skilltag: tag('Death Immunity', 'Buff') },
    ] },
    // Otra forma (los que se transforman): su primera habilidad es la PASIVA
    // y no se lanza: ni «guárdala» ni nada (Nana, Masha).
    { skilllist: [
      { skillname: "Molina's Gift", skilldesc: 'Upon taking fatal damage, removes all debuffs from Nana.', skilltag: tag('Death Immunity') },
      { skillname: 'Molina Blitz', skilldesc: 'Stuns enemies in an area.', skilltag: tag('CC', 'AOE') },
    ] },
  ] } } } }] } };
  const h = extraerHabilidades(ficha);
  eq(JSON.stringify(h), JSON.stringify([
    { n: 'Reverse Time', e: ['cc', 'inmortal'] },
    { n: 'Time Journey', e: ['aliados', 'limpia'] },
    // «Death Immunity» no es intocable: Argus no muere, pero se le controla.
    { n: 'Eternal Evil', e: ['limpia'] },
    { n: 'Healing Wave', e: ['cc'] },
    { n: 'Nether Realm', e: ['aliados', 'limpia'] },
    { n: 'Molina Blitz', e: ['area', 'cc'] },
  ]));
  // Una ralentización no es control duro, ni un «Buff» nada.
  eq(extraerHabilidades({ skillname: 'Slow', skilldesc: 'Slows by 40%.', skilltag: tag('Slow', 'Buff') }).length, 0);
});

test('la matriz de la corrida: sin filas nuevas se queda la guardada; de otro rango, no se funde con la guardada (3.37.0)', () => {
  const previo = { rank: 'glory', relaciones: { rango: 'mythic' }, counters: { A: { B: 0.51 }, C: { D: 0.49 } }, synergies: { A: { B: 0.5 } } };
  const vacia = relacionesDeLaCorrida(previo, { counters: { A: {} }, synergies: {} }, 'glory');
  ok(vacia.conservado && vacia.frescas === 0 && vacia.relations.counters.C.D === 0.49, `sin filas nuevas no conserva la guardada: ${JSON.stringify(vacia)}`);
  // Mismo rango que lo guardado: se funde fila a fila (C se conserva).
  const igual = relacionesDeLaCorrida(previo, { counters: { A: { B: 0.6 } }, synergies: { A: { B: 0.52 } } }, 'mythic');
  ok(!igual.conservado && igual.frescas === 1 && igual.relations.counters.A.B === 0.6 && igual.relations.counters.C?.D === 0.49, `con el mismo rango no funde: ${JSON.stringify(igual.relations)}`);
  // Otro rango: C no se queda con la fila de Mítico bajo la etiqueta de Gloria.
  const otro = relacionesDeLaCorrida(previo, { counters: { A: { B: 0.6 } }, synergies: {} }, 'glory');
  ok(otro.frescas === 1 && !otro.relations.counters.C && !otro.relations.synergies.A, `mezcla filas de dos rangos: ${JSON.stringify(otro.relations)}`);
  // Un fichero de antes de 3.35.0 (sin `relaciones`) es del rango de la ingesta.
  eq(relacionesDeLaCorrida({ rank: 'glory', counters: { C: { D: 0.4 } }, synergies: {} }, { counters: { A: { B: 0.6 } }, synergies: {} }, 'glory').relations.counters.C?.D, 0.4);
});

test('una fila de cruces o parejas con menos de la mitad que la guardada no la sustituye (3.60.1)', () => {
  // El 20 de octubre de 2026 la ruta del esquema daba 5+5 rivales por héroe y
  // la de academy los 132: con la medida de rutas caída, 58 filas enteras
  // iban a salir con 10 cruces.
  const fila = (n, v) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`R${i}`, v]));
  const previo = { rank: 'glory', relaciones: { rango: 'mythic' }, counters: { A: fila(10, 0.5), C: fila(10, 0.5) }, synergies: { A: fila(10, 0.5), C: fila(10, 0.5) } };
  const r = relacionesDeLaCorrida(previo, { counters: { A: fila(4, 0.6), C: fila(9, 0.6) }, synergies: { A: fila(10, 0.6), C: fila(3, 0.6) } }, 'mythic');
  eq(Object.keys(r.relations.counters.A).length, 10, 'la fila corta de cruces sustituye a la entera');
  eq(r.relations.counters.A.R0, 0.5, 'la fila corta de cruces se mezcla con la guardada');
  eq(r.relations.counters.C.R0, 0.6, 'una fila casi entera no entra');
  eq(r.relations.synergies.A.R0, 0.6, 'unas parejas enteras no entran porque los cruces eran cortos');
  eq(Object.keys(r.relations.synergies.C).length, 10, 'la fila corta de parejas sustituye a la entera');
  ok(r.frescas === 1 && r.frescasParejas === 1 && r.cortas === 1, `cuenta mal: ${JSON.stringify({ f: r.frescas, p: r.frescasParejas, c: r.cortas })}`);
  // Todas cortas: no hay nada nuevo y se conserva la guardada con su etiqueta.
  ok(relacionesDeLaCorrida(previo, { counters: { A: fila(2, 0.6), C: fila(2, 0.6) }, synergies: {} }, 'mythic').conservado, 'con todas las filas cortas no se da por conservada');
  // 3.60.2: de OTRO rango (se empieza de cero) lo corto se mide igual contra lo guardado.
  const otro = relacionesDeLaCorrida(previo, { counters: { A: fila(2, 0.6), C: fila(10, 0.6) }, synergies: { A: fila(2, 0.6), C: fila(3, 0.6) } }, 'glory');
  ok(otro.frescas === 1 && !otro.relations.counters.A && otro.cortas === 1, `de otro rango entra una fila corta: ${JSON.stringify({ f: otro.frescas, c: otro.cortas, A: otro.relations.counters.A })}`);
  eq(otro.cortasParejas, 2, 'las parejas cortas no se cuentan');
});

test('la curva por duración (3.43.0): seis tramos en orden, la de la forma real; con otros tramos o un valor imposible, nada', () => {
  eq(TRAMOS_CURVA.join(), TRAMOS.join(), 'la ingesta y el motor no hablan de los mismos tramos');
  const real = { code: 0, data: { records: [{ data: { total_win_rate: 0.59, time_win_rate: [
    { time_min: 20, win_rate: 0.5574 }, { time_max: 12, time_min: 10, win_rate: 0.6199 }, { time_max: 14, time_min: 12, win_rate: 0.6024 },
    { time_max: 16, time_min: 14, win_rate: 0.5899 }, { time_max: 18, time_min: 16, win_rate: 0.5784 }, { time_max: 20, time_min: 18, win_rate: 0.5766 },
  ] } }] } };
  eq(JSON.stringify(recogerCurva(real)), JSON.stringify([0.6199, 0.6024, 0.5899, 0.5784, 0.5766, 0.5574]), 'no ordena los tramos o no los lee');
  const cinco = structuredClone(real); cinco.data.records[0].data.time_win_rate.pop();
  eq(recogerCurva(cinco), null, 'guarda una curva con un tramo menos');
  const otros = structuredClone(real); otros.data.records[0].data.time_win_rate[0].time_min = 25;
  eq(recogerCurva(otros), null, 'guarda una curva con otros tramos (hablaría de otros minutos)');
  const rota = structuredClone(real); rota.data.records[0].data.time_win_rate[1].win_rate = 1.4;
  eq(recogerCurva(rota), null, 'guarda una curva con un winrate imposible');
  eq(recogerCurva({ data: { records: [] } }), null, 'saca una curva de una respuesta vacía');
});

test('la historia de la fuerza: solo lo descargado, una foto por día, diez días (3.50.0)', () => {
  const stats = { glory: { Atlas: { winRate: 0.51234, pickRate: 0.012345 } }, mythic: { Atlas: { winRate: 0.52, pickRate: 0.01 } }, epic: { Atlas: { winRate: 0.4 } } };
  const una = anotarHistoria([], stats, ['glory', 'mythic', 'epic'], '2026-10-08', { rangos: ['glory', 'mythic'] });
  eq(una.length, 1); eq(JSON.stringify(una[0].glory.Atlas), JSON.stringify([0.512, 0.0123]), 'redondeo');
  ok(!una[0].epic, 'guarda rangos que no se comparan');
  const conservado = anotarHistoria(una, stats, ['glory'], '2026-10-09', { rangos: ['glory', 'mythic'] });
  ok(conservado.at(-1).glory && !conservado.at(-1).mythic, 'un rango conservado (no descargado) entra en la foto de hoy');
  eq(anotarHistoria(una, stats, [], '2026-10-09', { rangos: ['glory', 'mythic'] }).length, 1, 'sin nada descargado se añade un día');
  const mismoDia = anotarHistoria(una, { glory: { Atlas: { winRate: 0.6, pickRate: 0.02 } } }, ['glory'], '2026-10-08', { rangos: ['glory', 'mythic'] });
  ok(mismoDia.length === 1 && mismoDia[0].glory.Atlas[0] === 0.6 && mismoDia[0].mythic, 'la última del día no sustituye solo su rango');
  let h = [];
  for (let d = 1; d <= 14; d++) h = anotarHistoria(h, stats, ['glory', 'mythic'], `2026-10-${String(d).padStart(2, '0')}`, { rangos: ['glory', 'mythic'] });
  eq(h.length, 10, `se guardan ${h.length} días`); eq(h[0].fecha, '2026-10-05');
  const dobles = anotarHistoria([{ fecha: '2026-10-01', glory: { Atlas: [0.4, 0] } }, { fecha: '2026-10-01', glory: { Atlas: [0.6, 0] } }], {}, [], '2026-10-02', { rangos: ['glory'] });
  ok(dobles.length === 1 && dobles[0].glory.Atlas[0] === 0.6, 'dos fotos del mismo día en lo previo');
  ok(anotarHistoria([{ fecha: 'mal' }, null], stats, ['glory'], 'tampoco', { rangos: ['glory'] }).length === 0, 'entradas o fechas sin forma');
});

test('las imágenes servidas por un proxy guardan la dirección de Moonton y no mueven la huella del kit (3.57.2)', () => {
  // La forma real desde el 11 de octubre de 2026: cada imagen envuelta en wsrv.nl.
  const moonton = 'https://akmweb.youngjoygame.com/web/svnres/img/test/homepage_2_2_16_1232_1/100_da894b37bfb5cadb32307f371f31918a.png';
  const proxy = `https://wsrv.nl/?url=${encodeURIComponent(moonton)}`;
  eq(urlOriginal(proxy), moonton, 'no se desenvuelve el proxy');
  eq(urlOriginal(moonton), moonton, 'una dirección normal se toca');
  eq(urlOriginal('https://wsrv.nl/?url=javascript%3Aalert(1)'), 'https://wsrv.nl/?url=javascript%3Aalert(1)', 'se desenvuelve algo que no es una imagen http');
  const texto = 'Miya fires arrows that deal 120 Physical Damage to enemies in a line and slow them.';
  const ficha = (url) => ({ data: { records: [{ data: { hero: { data: { heroid: 1, head: url, skill: [{ skilldesc: texto }] } } } }] } });
  eq(extraerCara(ficha(proxy)), moonton, 'la cara se guarda con la dirección del proxy');
  eq(huellaTexto(ficha(proxy)), huellaTexto(ficha(moonton)), 'cambiar la dirección de una imagen mueve la huella del kit');
  ok(huellaTexto(ficha(moonton)) !== huellaTexto({ data: { records: [{ data: { hero: { data: { heroid: 1, head: moonton, skill: [{ skilldesc: texto.replace('slow', 'stun') }] } } } }] } }), 'cambiar el texto ya no mueve la huella');
});

test('los objetos sin la ruta larga conservan su defensa y sus efectos; con ella, manda ella (3.81.1)', () => {
  const previo = { 1: { nombre: 'Athena', magica: 22, efectos: ['vida'] }, 2: { nombre: 'Blade', fisica: 0, efectos: ['antisanacion'] }, 3: { nombre: 'Boots' } };
  // La corta puede traer algún efecto (el crítico por sus estadísticas): eso no dice que la larga respondiera.
  const corta = { 1: { nombre: 'Athena', icono: 'a' }, 2: { nombre: 'Blade', icono: 'b', efectos: ['critico'] }, 3: { nombre: 'Boots' }, 4: { nombre: 'Nuevo' } };
  const r = fundirEquipo(previo, corta);
  eq(JSON.stringify(r.equipo[1]), JSON.stringify({ nombre: 'Athena', icono: 'a', tipo: null, magica: 22, efectos: ['vida'] }), 'Athena pierde su defensa con la ruta corta');
  eq(JSON.stringify(r.equipo[2].efectos), JSON.stringify(['antisanacion', 'critico']), 'los efectos de antes no se juntan con los de hoy');
  ok(r.equipo[4] && r.conservados === 2, `${r.conservados} conservados`);
  // Con la ruta larga, lo de hoy manda: un efecto quitado en un parche no vuelve.
  const larga = { 1: { nombre: 'Athena', magica: 25 }, 2: { nombre: 'Blade' } };
  const l = fundirEquipo(previo, larga);
  // (Con la larga, Blade se queda sin la antisanación de antes.)
  ok(l.equipo[1].magica === 25 && !l.equipo[2].efectos && l.conservados === 0, JSON.stringify(l));
  // Sin nada fresco, lo de antes entero.
  eq(fundirEquipo(previo, {}).equipo, previo);
  // La corta caída (3.81.2): llega la larga sin Boots; con una ruta caída se conserva, con todas respondiendo se quita (retirado).
  const sinBoots = fundirEquipo(previo, larga, { completo: false });
  ok(sinBoots.equipo[3]?.nombre === 'Boots' && sinBoots.equipo[1].magica === 25 && sinBoots.conservados === 1, JSON.stringify(sinBoots));
  ok(!fundirEquipo(previo, larga, { completo: true }).equipo[3], 'un objeto retirado se queda aunque respondan todas las rutas');
  const cortaSola = fundirEquipo(previo, { 1: { nombre: 'Athena' } }, { completo: false });
  ok(cortaSola.equipo[1].magica === 22 && cortaSola.equipo[3]?.nombre === 'Boots' && cortaSola.conservados === 3, JSON.stringify(cortaSola));
});

test('una fila conservada se cose a las nuevas: los cruces siguen sumando 1 y las parejas siguen iguales (3.65.3)', () => {
  // Ayer: tres héroes, cruces antisimétricos y parejas simétricas.
  const previo = {
    rank: 'glory',
    counters: { A: { B: 0.6, C: 0.45 }, B: { A: 0.4, C: 0.52 }, C: { A: 0.55, B: 0.48 } },
    synergies: { A: { B: 0.51, C: 0.49 }, B: { A: 0.51, C: 0.5 }, C: { A: 0.49, B: 0.5 } },
  };
  const copia = JSON.stringify(previo);
  // Hoy A no llega (500); B y C sí, con otros números.
  const hoy = { counters: { B: { A: 0.3, C: 0.5 }, C: { A: 0.7, B: 0.5 } }, synergies: { B: { A: 0.53, C: 0.47 }, C: { A: 0.46, B: 0.47 } } };
  const r = relacionesDeLaCorrida(previo, hoy, 'glory');
  const c = r.relations.counters, s = r.relations.synergies;
  for (const [x, fila] of Object.entries(c)) for (const [y, v] of Object.entries(fila)) ok(Math.abs(v + c[y][x] - 1) < 1e-9, `c[${x}][${y}] + c[${y}][${x}] = ${v + c[y][x]}: una fila de ayer contra una de hoy`);
  for (const [x, fila] of Object.entries(s)) for (const [y, v] of Object.entries(fila)) eq(v, s[y][x], `s[${x}][${y}] ≠ s[${y}][${x}]`);
  eq(c.A.B, 0.7); eq(c.A.C, 0.3); eq(s.A.B, 0.53);
  eq(r.recosidas, 4, 'no cuenta lo cosido');
  eq(JSON.stringify(previo), copia, 'coser toca el fichero de antes');
  // Una celda que la fila de ayer no tenía no se inventa.
  const sinC = relacionesDeLaCorrida({ ...previo, counters: { ...previo.counters, A: { B: 0.6 } } }, hoy, 'glory');
  eq(Object.keys(sinC.relations.counters.A).join(), 'B', 'inventa una celda que no había');
});

test('los tocados por el parche (3.102.0): la huella de las habilidades ve las cifras, y cada tocado se marca con su día durante la ventana', () => {
  // Las de Aldous el 11 de noviembre de 2026: solo cambió la recarga.
  const ficha = (cd, texto = 'Aldous consumes Soul Steal stacks to <font color="x">explode</font>, dealing damage.') => ({ data: { hero: { data: { heroskilllist: [{ skilllist: [
    { skillname: 'Contract: Explosion', skilldesc: texto, 'skillcd&cost': cd },
    { skillname: 'Soul Steal', skilldesc: 'Passive.', 'skillcd&cost': '' },
  ] }] } } } });
  const antes = huellaDeHabilidades(ficha('CD: 12   Mana Cost: 80'));
  ok(/^[0-9a-f]{8}$/.test(antes), `sin huella: ${antes}`);
  ok(antes !== huellaDeHabilidades(ficha('CD: 9.5   Mana Cost: 80')), 'no ve un cambio de recarga');
  ok(huellaDeHabilidades(ficha('CD: 12', 'Deals 300 damage.')) !== huellaDeHabilidades(ficha('CD: 12', 'Deals 250 damage.')), 'no ve un cambio de cifras en el texto');
  eq(huellaTexto(ficha('CD: 12', 'Deals 300 damage to enemies in a long line around him.')), huellaTexto(ficha('CD: 9', 'Deals 250 damage to enemies in a long line around him.')), 'la huella de las etiquetas empieza a ver cifras');
  eq(huellaDeHabilidades(ficha('CD: 12', 'Deals <b>300</b>  damage.')), huellaDeHabilidades(ficha('CD: 12', 'Deals 300 damage.')), 'cambia con etiquetas o espacios');
  eq(huellaDeHabilidades({ data: { nada: 'x' } }), null);
  const h = (name, kitCifras) => ({ name, ...(kitCifras ? { kitCifras } : {}) });
  const previo = { heroes: [h('Atlas', 'a'), h('Gloo', 'g'), h('Diggie', 'd'), h('Estes', 'e'), h('Floryn', 'f'), h('Rafaela', 'r')], tocados: { Kalea: '2026-11-11', Viejo: '2026-11-01', Roto: 'ayer' } };
  // Cambian Atlas y Gloo; Diggie sin ficha hoy no inventa nada; Kalea se queda dentro de la semana.
  let r = anotarParche(previo, [h('Atlas', 'A'), h('Gloo', 'G'), h('Diggie'), h('Estes', 'e'), h('Floryn', 'f'), h('Rafaela', 'r')], '2026-11-14', { dias: 7 });
  eq(JSON.stringify(r.tocados), JSON.stringify({ Atlas: '2026-11-14', Gloo: '2026-11-14', Kalea: '2026-11-11' }), `tocados: ${JSON.stringify(r)}`);
  ok(!r.reescrito && r.comparables === 5, JSON.stringify(r));
  // Pasada la semana se cae; un día después de la fecha de lo guardado, no.
  eq(JSON.stringify(anotarParche(previo, [], '2026-11-18').tocados), '{}', 'se queda pasada la ventana');
  eq(JSON.stringify(anotarParche(previo, [], '2026-11-17').tocados), JSON.stringify({ Kalea: '2026-11-11' }), 'se cae antes de la ventana');
  // Sin huellas guardadas (la primera corrida) no se marca a nadie.
  eq(Object.keys(anotarParche({ heroes: [h('Atlas')] }, [h('Atlas', 'A')], '2026-11-14').tocados).length, 0, 'marca sin nada con que comparar');
  // Más de la mitad a la vez es la API reescribiendo textos, no un parche.
  eq(PARCHE_MAX_PROPORCION, 0.5);
  r = anotarParche({ heroes: [h('Atlas', 'a'), h('Gloo', 'g'), h('Estes', 'e')] }, [h('Atlas', 'A'), h('Gloo', 'G'), h('Estes', 'e')], '2026-11-14');
  ok(r.reescrito && !Object.keys(r.tocados).length, `marca una reescritura de la API: ${JSON.stringify(r)}`);
  // Otro cambio a uno ya tocado le reinicia la semana.
  eq(anotarParche({ heroes: [h('Atlas', 'a'), h('Gloo', 'g'), h('Estes', 'e')], tocados: { Atlas: '2026-11-11' } }, [h('Atlas', 'B'), h('Gloo', 'g'), h('Estes', 'e')], '2026-11-14').tocados.Atlas, '2026-11-14');
});

test('las opciones: un valor que empieza por -- no es valor; el rango pedido y su respaldo se bajan siempre; con la base fijada no se sale a mlbb.gg', () => {
  const a = parseArgs(['--out', '--iconos', '/tmp/x', '--days', '7']);
  ok(a.out === true && a.iconos === '/tmp/x' && a.days === '7', `parseArgs: ${JSON.stringify(a)}`);
  const op = leerOpciones(['--ranks', 'epic', '--rank', 'glory', '--days', 'x'], {});
  eq(op.ranks.join(), 'mythic,epic,glory', 'sin el pedido o su respaldo, la fecha del fichero no avanza nunca');
  eq(op.dias, 7, 'una ventana ilegible no cae a 7 días');
  ok(op.bases.length === 3 && op.tiers, 'sin base fijada no se prueban las conocidas ni la tier list');
  const fija = leerOpciones(['--pausa', '0'], { MLBB_API_BASE: 'http://127.0.0.1:9/api' });
  ok(fija.bases.join() === 'http://127.0.0.1:9/api' && fija.tiers === null && fija.pausa === 0, `con la base fijada sale a otra parte: ${JSON.stringify(fija)}`);
  eq(leerOpciones(['--base', 'http://127.0.0.1:9/api', '--tiers', 'http://127.0.0.1:9/api/v1/'], {}).tiers, 'http://127.0.0.1:9/api/v1');
});

test('la línea vive en el nivel 8 de la respuesta: se lee hasta HONDURA y no más', () => {
  const envolver = (n, hoja) => (n ? { data: envolver(n - 1, hoja) } : hoja);
  // roadsort → lista → objeto → road_sort_title: la cadena queda tres niveles bajo el envoltorio.
  const fila = (n) => envolver(n, { roadsort: [{ road_sort_title: 'Jungle' }] });
  eq(extraerLineas(fila(8)).join(), 'jungle', 'la línea del nivel 8 no se lee: los 133 salían sin línea');
  eq(extraerLineas(fila(HONDURA - 3)).join(), 'jungle', 'no se baja hasta HONDURA');
  eq(extraerLineas(fila(HONDURA - 2)).length, 0, 'se baja más allá de HONDURA');
  eq(extraerRol(envolver(8, { sortid: [{ sort_title: 'Mage' }] })), 'mage');
});

test('lo guardado por una versión anterior no arrastra los campos que ya no se escriben', () => {
  const previo = {
    patchAvgWinRate: 0.5, roamCoverage: { total: 1 }, rank: 'glory',
    heroes: [{ name: 'A', id: 1, role: 'tank', lane: '', lanes: ['roam'] }],
    stats: { A: { winRate: 0.5, pickRate: 0.1, banRate: 0.2, matches: null, heroId: 1 } },
    statsByRank: { glory: { A: { winRate: 0.5, matches: null, heroId: 1 } } },
  };
  const limpio = sinCamposMuertos(previo);
  eq(JSON.stringify(limpio), JSON.stringify({
    rank: 'glory',
    heroes: [{ name: 'A', id: 1, role: 'tank', lanes: ['roam'] }],
    stats: { A: { winRate: 0.5, pickRate: 0.1, banRate: 0.2, heroId: 1 } },
    statsByRank: { glory: { A: { winRate: 0.5, heroId: 1 } } },
  }), `quedan campos muertos: ${JSON.stringify(limpio)}`);
  ok('lane' in previo.heroes[0] && 'matches' in previo.stats.A, 'limpiar toca el fichero de antes');
  eq(sinCamposMuertos(null), null);
});
