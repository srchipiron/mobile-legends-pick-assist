# Pendiente

Solo lo abierto: lo hecho está en el CHANGELOG y en git.

- **La mejora nocturna no llega a la base de datos** (desde el 28-11-2026, catorce noches seguidas a 11-12): el entorno de nube de la rutina bloquea `otjgihlmvryzlqivynxp.supabase.co` (403 del proxy), así que no ve partes, partidas ni recortes de la tablet. Javi añade ese host en *Allowed domains* del entorno (o le da uno propio a este repo); también `srchipiron.github.io`, para comprobar `version.json`.
- **La tier list de mlbb.gg está caducada** (la última es del 26-11-2026; desde el 10-12 la app no la enseña): la rutina «Tier list semanal» no llega a `mlbb.gg` (403 del proxy). Javi añade `mlbb.gg` en *Allowed domains* o corre `node scripts/actualizar-tiers.mjs` desde Termux.
- **El mantenimiento de los lunes no puede abrir su PR** (30-11-2026): «GitHub Actions is not permitted to create or approve pull requests». Javi activa *Allow GitHub Actions to create and approve pull requests* en Settings → Actions → General del repo, o decide que el workflow solo deje la rama.
- **Las victorias dudosas** del 26-10 al 10-11-2026: Javi las confirma o cambia en «Tus partidas».
- **Seguridad, decisiones suyas** (revisión del 11-11): proteger `main` con PR o confirmar las actualizaciones de la APK; HMAC por petición en vez del código en claro por la wifi; topes globales y quitar a `anon` `partes_recientes`/`recortes_recientes`; `LECTOR_FIRMA_CLAVE` de 32 caracteres o más.
- **Dos cambios de Supabase sin aplicar** (de 3.83.1): `recortes_recientes` sin las miniaturas del final y `mis_recortes` sin contarlas en sus 50. Los pega Javi en el SQL Editor.
- **El origen compartido** `srchipiron.github.io` con otra app suya: cualquier página de ese origen lee el token. Dominio propio o mover la otra app.
- **Sin medir en la tablet**: los FPS del juego con la grabación; la pantalla de carga contra el minimapa; si la burbuja molesta.
- **Caras que esperan un segundo draft**: Barats y su Floryn rosa.
- **Un héroe nuevo**: la deducción de etiquetas lo cubre; `derivar-tags.mjs` regenera las tablas y su `kit` se actualiza al revisar sus etiquetas.
- **Partidas sin resultado (≈1 al día)**: en las de «ya hay otro draft» (15–18-11) la tablet solo vio la pantalla de estadísticas (pestañas Equipamiento/Atributos), no la de VICTORY/DEFEAT, que pasa entre dos capturas de la ráfaga (cada 2 s). Desde 4.0.6 la tablet sube esa pantalla en alta resolución (`tipo: 'pantalla-final'`, la franja de arriba sin nombres a 1600 px, una al día): falta mirar las que lleguen y ver si dice el resultado; hasta entonces se pregunta «¿Cómo acabó?».
