# Lecciones

Lo que salió mal una vez y la prueba o la regla que lo vigila hoy. Una línea por
lección. Léelo antes de tocar una zona que no conozcas. La crónica de cada una,
con fechas e incidencias, está en `docs/archivo/errores-3.102.md`.

## Pruebas (todas las zonas)

- Una prueba con plazo fijo dejaba fuera a las asíncronas en GitHub → `node --test` espera todo y una que falla tarde cuenta.
- Código suelto tras las pruebas corre ANTES que ellas con `node --test` → limpieza en `after()` (4.0).
- Un guardarraíl con una expresión que no casaba con nada pasó años en verde → toda guarda nueva se rompe a propósito (mutación) antes de fiarse.
- Una guarda que busca texto se salta con un comentario o un alias → leer por FORMA (AST, pasos troceados), nunca `includes` sobre texto con comentarios.
- Siete pruebas exigían que el dato del día fuera bueno y pararon despliegues legítimos → sobre datos reales se prueba la REACCIÓN del código; los estadísticos, sobre `fixtures/meta-sintetico.mjs`.
- Pruebas que dependían del orden de un fichero → valores sintéticos por NOMBRE (`porNombre`).
- Al cambiar el modelo, una prueba perdió poder sin fallar → re-mutar al cambiar lo que vigila, no solo re-pasar.
- Al partir en capas (3.0) se perdió la prueba que cruzaba capas → inventario por comportamiento antes de borrar ninguna.
- Un reloj simulado que suma el real → acotar con el real; las pruebas de la vigilancia llevan su reloj.
- Un servidor de prueba sin cerrar colgaba la corrida → `finally`.
- Una prueba de navegador con su servidor en el mismo proceso no mide plazos con esperas fijas → se mira dentro de la página.
- Las pruebas de la tablet dejaban a la app preguntar a GitHub de verdad por la última APK: al salir la 4.0.7, Ajustes dijo «hay la 4.0.7» y «Pruebas de interfaz» se puso en rojo sin tocar código (29-11-2026) → `conTablet` contesta 404 de GitHub salvo que la prueba diga otra cosa; una prueba de navegador no depende de la red de fuera.
- Una prueba de navegador con un draft «medido» dejó de medir al llegar un meta nuevo (Eudora, 1-12-2026) → la guarda «la prueba no mide nada» lo dice; se cambia el draft por otro medido con el meta del día, nunca se quita la guarda (4.0.8).
- Cambiar el draft «medido» por otro no basta: el meta del 5-12-2026 rompió también a Pharsa → la prueba de «Sinergia» prueba una lista de compañeros y usa el primero con el que mide; si ninguno, la guarda falla con todos (comprobado con la lista solo con Eudora) (4.0.9).
- Una prueba de navegador daba por hecho que la tarjeta enseña la tier de mlbb.gg, pero las tiers caducan a los `TIERS_CADUCAN_DIAS` (14) y la de 26-11-2026 caducó el 10-12 (la rutina de tiers no llega a mlbb.gg): «Pruebas de interfaz» en rojo sin tocar código → la prueba decide con el reloj de hoy y la fecha servida, contada a mano (no con `tiersVigentes`, para no heredar su fallo): vigente, exige la letra; caducada, exige que no salga (comprobado haciendo que nunca caduquen) (4.0.10).
- Una prueba comparaba la burbuja (tres baneos: `FILA` añade dos) con `recomendar` de un solo baneo, y el redondeo lo tapaba hasta que un meta cayó en 52,48 % frente a 52,50 % y paró la publicación (27-12-2026) → los dos lados salen del MISMO draft y se compara la probabilidad exacta, no solo el texto redondeado (`solo.test`, 4.0.16).

## Motor

- Grafías distintas dejaban héroes sin datos → todo por `nombreClave`, matrices indexadas en sus dos niveles, `buscar` con respaldo crudo (`nombres`, `matrices.test`).
- El orden decide números (catálogo, `Object.entries`, ordenaciones estables, primer máximo, consumo del azar) → una reescritura se verifica con paridad (`docs/paridad.md`).
- Centros en la media simple favorecían al equipo con más héroes en pantalla → «lo que cabe esperar de lo que SALE»: ponderado por pick, parejas de líneas distintas, equilibrio por subconjuntos de líneas (`draft.test`, `modelo.test`).
- Entre cuotas un `?? 1` le daba a un héroe nuevo el peso de todos → el «no sé» vale 0.
- Umbrales de cruce escritos a mano (0,53 en tres sitios) → percentiles medidos en `matrices.js`; ESLint prohíbe otro.
- Motivos cortados antes de quitar los comunes → filtrar (>60 %) ANTES de cortar a tres; una regla por etiqueta solo se dice si el cruce va en su sentido (`ranking.test`).
- El rival enemigo a enemigo se equivocaba en el 10–21 % → reparto conjunto, margen 0,20 y encaje mínimo (`lineas.test`); aliados sin tu línea (`equipo.test`).
- Un corte duro sobre algo que crece solo (99 → 100 partidas) cambiaba el nº1 → encogimiento continuo.
- Un estadístico sin su error típico avisaba «peor que una moneda» con el modelo perfecto → siempre con su ±.
- Cambiar `evaluarDraft` sin subir `VERSION_MODELO` → la huella de `modelo.test` falla.
- El diagnóstico llamaba al ranking por su cuenta y medía otro modelo (3.93–3.102) → todo por `draft.js`; prueba en `diagnostico.test` (4.0).
- `ajustar-modelo.mjs` y `medir-pro.mjs` medían con `meta.stats` (Gloria en crudo) y no con lo que usa el motor: al reiniciarse la temporada (24-12-2026) la escala salió 0,13 ± 0,05, la prueba falló y paró dos publicaciones, con la app ya en Mítico → `contextoDe` sale de `prepararDatos` (0,25 ± 0,06; el modelo pasa de AUC 0,540 a 0,558) y `modelo-medido.test` exige las mismas estadísticas (4.0.15).
- Peel a un tanque → `hayQueProtegerlo` en parejas, peligro y plan.
- Banear tu propio pick fijado → `conTuPick` (`draft.test`).

## Interfaz

- Usar algo antes de declararlo dejó la app en negro → ESLint `no-use-before-define`.
- La × oculta en móvil y reglas tras el primer `@media` → `scripts/comprobar/css.mjs`.
- Un desborde solo se ve en el ancho MÍNIMO y con el contenedor LLENO (`responsive.e2e`); la nº1 asoma en 360×640 (`primera-pantalla.e2e`).
- Tarjetas con `overflow: hidden` en una rejilla de alto fijo: su mínimo es 0, las filas se encogían (41 px) y «Plan y objetos» no se podía tocar en el ordenador (incidencia 163, un mes abierta) → `grid-auto-rows: max-content` y `pc.e2e` mide cada botón contra su tarjeta (4.0.14).
- `filter`/`transform` en un ancestro de algo `fixed` lo descoloca.
- Lo que se toca a contrarreloj no se mueve bajo el dedo (orden estable, rejilla calculada al abrir).
- Nada con efectos dentro de un updater de `setState`.
- Lo diferido lleva la marca del draft para el que se calculó (`robustez`, consejo).
- Lo automático que escribe donde también toca la persona respeta lo que ella quitó (`rechazados`, `aMano`).
- «Una vez por draft» se marca en lo que sobrevive a una recarga, no en un ref.
- Un informe que dice «bien» tiene que haber visto con qué: falta de dato es aviso.
- No se commitea con las pruebas de navegador en marcha (una compilaba con la versión cambiada).
- Dos cambios del draft en el mismo tic (la partida apuntada y el draft nuevo de la tablet) leían el draft del render anterior → la partida primero y `actual` al momento (`lector.e2e`, 4.0).
- Lo que se le manda a otro aparato se compara con lo que ESE aparato tiene ahora, no con la última copia: un «Deshacer» volvía a lo copiado y no salía (`conocida`, `lector.e2e`, 4.0).
- Una respuesta en vuelo vuelve a mirar las guardas al llegar (la hoja abierta), no solo al salir.

## Lector (tablet)

- La seguridad se vigila por FORMA y la prueba se porta antes que el código (`lector.test`, `android.test`).
- Lo aprendido nunca manda sobre lo medido; nada se aprende en marcha del resultado (142 de 145 victorias falsas, 3.99.0) → plantillas fijas medidas y aviso con 10 iguales seguidas.
- Una pantalla que el juego cambia se mide con una captura que manda la propia tablet (cabecera, 4.0.1), no pidiéndosela a Javi; y la geometría vieja se queda de respaldo (`BANEOS_ANTES`, 4.0.2).
- La puerta de reserva (abrir por los picks) abría drafts falsos con el marcador de la partida y apuntaba derrotas que no eran (20 y 22-11) → solo cuentan caras seguras (`PICK_SEGURO`, medido en pantallas reales de dentro y fuera del draft, 4.0.7).
- Lo que identifica una pantalla (fila de baneos) va antes que lo que se lee en ella; una puerta de una sola zona necesita otra entrada (4 picks) y su aviso.
- Una zona que deja de leerse da falsos sueltos → un baneo cuenta junto a otro, un elegido no es baneado, se cuentan héroes distintos, un héroe ocupa un hueco.
- Tu fila por la última lectura daba el héroe de un compañero → por mayoría.
- Dos que pueden llevar lo mismo se pisan → una sola conductora del draft: la tablet (protocolo 2, 4.0).
- Al cambiar el ritmo de un bucle, toda ventana contada en vueltas pasa a tiempo.
- Un fallo que se repite en cada vuelta (sin grabar: 214 líneas en dos días) tapa el resto del parte → una línea por racha y otra al volver (`puente-lector.test`, 4.0.4).
- Un `catch` mudo en un aparato sin logcat → cada bucle deja su estado en `salud.json`, el registro o el parte.
- El Node de la APK no entiende `\p{}` ni el indicador `v` → prohibidos en todo lo que carga la APK.
- Dos peticiones de grabar → `SecurityException` en bucle → una sola, con cerrojo.
- «Contesta como el mío» no es «es el mío» → el reto PBKDF2 antes de dar el código.
- Lo que manda a borrar se lee con la clave del dueño, nunca de una tabla pública.
- Arreglar el lector no arregla lo ya apuntado → `esDudosa`/`conResultado` en toda medida.
- Un fichero de datos ilegible no se carga vacío en silencio: se aparta y deja su línea, o lo siguiente que se escribe borra el historial (`en-tablet.test`, 4.0).
- El esquema de `versionCode` desbordó en 3.100.0 (4.0.0 habría sido menor que 3.102.0) → `mayor·1e6 + menor·1e3 + parche`, con prueba de que no baja (4.0).

## Datos (ingesta)

- La ingesta se EJECUTA entera contra una API simulada, a temporales, y se comprueba que sale lo servido, no lo conservado (`ingesta-simulada`).
- Elegir ruta midiendo lo que trae; una fila de menos de la mitad no sustituye (`esCorta`).
- Leer el esquema OpenAPI, no adivinar parámetros; nunca rutas de la cuenta.
- Todo «conservo lo anterior» se pregunta qué metadato deja de ser verdad (fechas por recurso, `relaciones.ultima`).
- El comparador mira lo guardado Y el máximo del historial (`FIJAS`).
- Fundir por filas una matriz antisimétrica rompe la simetría → `recoser`.
- Caché «para siempre» con la huella del contenido en el nombre (`?v=`).
- Fechas en UTC.
- Un cambio de `supabase/esquema.sql` no está hecho hasta aplicarlo y probarlo como `anon`.
- Un campo que la API vacía para TODOS (`skilltag: []` en las 626 habilidades, 17-12-2026) no es un rework: borraba las habilidades, el comparador lo paraba y la app estuvo seis días con el mismo meta → sin una sola etiqueta en la ficha se conservan las guardadas (`leerFicha`, `ingesta.test` e `ingesta-simulada.test`) y el registro dice qué etiquetas llegan (4.0.11 y 4.0.12).

## Bots, CI y publicación

- Las guardas de los workflows se barren en TODOS (`workflows.test`): ingesta con `--out` y comparador, plazos, `shell: bash`, rebase antes del push, reintentos que acaban en rojo, SHA fijado.
- `npm test | tail` devuelve el código de `tail` → mirar el código de salida de `npm test`.
- Lo publicado también es estado: el despliegue no vuelve a datos más viejos que los de Pages.
- Un push con `GITHUB_TOKEN` no dispara `on: push` → los bots que commitean van en `workflow_run` de `deploy.yml`.
- Tras una tanda de versiones, revisión a la contra (`/revisar`).
- Un aviso con la lista entera en el título funcionó hasta que la lista creció (127 kits, 1.045 caracteres): GitHub contesta 422 a más de 256 y el mantenimiento del 28-12-2026 se paró ahí, sin regenerar las tablas → `tituloConLista` corta y añade la huella de la lista entera, para que otra lista siga avisando (`bots.test`, 4.0.17).
