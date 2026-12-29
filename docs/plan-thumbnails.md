# Plan de mejoras — Thumbnails

Estado actual: generación en backend (`ffmpeg` / `pdftoppm`), caché en disco, `ETag` + `304`, y frontend con `<img loading="lazy">`. El patrón base está bien; este plan cierra correctitud, rendimiento y deuda.

- Fecha: 2026-12-09
- Alcance: `backend/src/modules/files/`, `backend/src/config.rs`, `backend/src/state.rs`, `frontend/src/components/ui/`, `frontend/next.config.ts`
- Regla del repo: sin comentarios en el código, sin commits. Los commits los hace el humano al revisar.

## Cómo usar este plan

1. Elegí una ola de la sección **Ejecución por olas**.
2. Asigná un agente por ítem o por grupo, respetando **un solo agente por archivo a la vez**.
3. Pasale al agente: objetivo, archivos permitidos, contrato y criterios de aceptación del ítem.
4. El agente reporta archivos tocados + comandos ejecutados. No commitea.
5. Revisás el diff y marcás el ítem como `Hecho` en el tablero.
6. La integración se valida al final de cada ola con la sección **Verificación**.

### Reglas para los agentes

- No hacer commits.
- No agregar comentarios en el código.
- No cambiar el contrato HTTP sin actualizar este documento.
- No tocar archivos fuera del alcance del ítem.
- Reportar archivos tocados, comandos ejecutados y resultados.

### Contrato HTTP vigente

```text
GET /api/files/thumbnail/video?path=<ruta visible>
GET /api/files/thumbnail/image?path=<ruta visible>
GET /api/files/thumbnail/pdf?path=<ruta visible>

200 image/jpeg
304 si If-None-Match coincide con el ETag
400 path inválido
404 no existe, no es archivo o extensión no soportada
503 falla la generación

Headers de éxito:
Cache-Control: public, max-age=86400
ETag: "<hash>"
```

## Clasificación de criticidad

| Nivel | Significado | Criterio de salida |
| --- | --- | --- |
| P0 | Bloqueante | Puede servir datos inválidos, romper el arranque o degradar la funcionalidad básica. Se corrige antes de dar la feature por cerrada. |
| P1 | Importante | Impacto directo en RAM, latencia o trabajo duplicado. Próxima iteración. |
| P2 | Deuda | Calidad, mantenibilidad y operación. Backlog planificado. |
| P3 | Cosmético | Mejoras menores sin impacto funcional. |

## Resumen

| ID | Ítem | Criticidad | Área | Esfuerzo | Depende de |
| --- | --- | --- | --- | --- | --- |
| TH-01 | Escritura atómica (tmp + rename) | P0 | Backend | S | — |
| TH-02 | Limpieza fuera del camino crítico | P0 | Backend | M | — |
| TH-03 | Directorio de caché determinista y creado al arrancar | P0 | Backend | S | — |
| TH-04 | Frame representativo y flags de ffmpeg | P0 | Backend | S | — |
| TH-05 | Single-flight (evitar generación duplicada) | P1 | Backend | M | TH-01 |
| TH-06 | Lectura de thumbnail sin bloquear el runtime | P1 | Backend | S | — |
| TH-07 | Caché negativa para fallos | P1 | Backend | M | TH-01 |
| TH-08 | Enum `ThumbnailKind` en lugar de `&str` | P1 | Backend | M | TH-01, TH-05, TH-07 |
| TH-09 | `thumbnail_type` en el listado (fin del drift front/back) | P1 | Backend + Frontend | M | TH-08 |
| TH-10 | `content-visibility` / virtualización en la lista | P1 | Frontend | S | — |
| TH-11 | URL del backend por variable de entorno | P1 | Frontend | S | — |
| TH-12 | Configuración por entorno (ancho, límite, concurrencia, timeout) | P2 | Backend | S | TH-03 |
| TH-13 | LRU real o FIFO documentado | P2 | Backend | M | TH-02 |
| TH-14 | Limpieza de frontend (`containerRef`, `.ico`) | P2 | Frontend | S | — |
| TH-15 | Detalles finos (hex, ETag, metadata, headers, docs, logs) | P3 | Backend | S | — |
| TH-16 | Thumbnail bloquea symlinks fuera del root | P0 | Backend | S | — |
| TH-17 | Frescura de la caché del navegador | P2 | Frontend | S | — |

## Trazabilidad con la revisión original

Los 15 puntos de la revisión están cubiertos. El mapeo no es 1:1 porque dos puntos se fusionaron en un ítem y los detalles finos se agruparon en otro.

| Punto original | Ítem del plan |
| --- | --- |
| 1. Escritura atómica | TH-01 |
| 2. Single-flight | TH-05 |
| 3. `std::fs::read` síncrono | TH-06 |
| 4. `cleanup` en el camino crítico | TH-02 |
| 5. Frame negro / flags de ffmpeg | TH-04 |
| 6. Caché negativa | TH-07 |
| 7. Enum `ThumbnailKind` | TH-08 |
| 8. `thumbnail_type` en el listado | TH-09 |
| 9. LRU vs FIFO | TH-13 |
| 10. Configuración hardcodeada | TH-12 |
| 11. `cache_dir` relativo | TH-03 |
| 12. `content-visibility` / virtualización | TH-10 |
| 13. `containerRef` sin uso | TH-14 |
| 14. IP hardcodeada en `next.config.ts` | TH-11 |
| 15. `.ico` genera request inútil | TH-14 |
| Detalles finos (hex, ETag, metadata, `nosniff`, docs, logs) | TH-15 |

## Detalle por ítem

### TH-01 · P0 · Escritura atómica

**Problema.** `ffmpeg` y `pdftoppm` escriben directo en `<hash>.jpg`. Si vence el timeout o se mata el proceso, queda un archivo truncado y `exists()` lo sirve como válido en la próxima request.

**Encargo.** Generar en `<hash>.jpg.tmp` y mover con `tokio::fs::rename` al nombre final. Si falla la generación, borrar el `.tmp`. Aplicar el mismo patrón al PDF (prefijo temporal + rename).

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Ningún archivo `.jpg` aparece en caché si la generación falló o expiró.
- Un timeout no deja archivos `.tmp` huérfanos.
- Dos generaciones consecutivas del mismo archivo producen un JPEG válido.

**Esfuerzo.** S.

### TH-02 · P0 · Limpieza fuera del camino crítico

**Problema.** `cleanup` se ejecuta con `await` en cada generación, recorre el directorio y hace `stat` de todos los archivos. Con miles de thumbs agrega latencia a cada miss. Además puede borrar un archivo que otro request está por servir, provocando 500.

**Encargo.**
- Ejecutar la limpieza en una tarea de background: al arrancar y luego cada 10 minutos.
- No borrar archivos con `mtime` menor a 60 segundos.
- Calcular el tamaño con `entry.metadata()` del `read_dir` en lugar de un `metadata` extra por archivo.
- Ignorar errores de limpieza sin afectar la respuesta.

**Implementación final.** `spawn_pruner` corre al crear la app y repite cada 10 minutos, independiente de las generaciones. Además elimina marcadores `.fail`/`.retry` vencidos y `.tmp` huérfanos aunque la caché esté por debajo del límite.

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- La latencia de un cache miss no incluye el recorrido completo del directorio.
- La limpieza nunca elimina el archivo recién generado.
- Bajo 512 MB no se borra nada.

**Esfuerzo.** M.

### TH-03 · P0 · Directorio de caché determinista y creado al arrancar

**Problema.** Si `HOME` no existe, `cache_dir` cae en `.cache/mini-control-termux` relativo al directorio de trabajo del servicio. Un servicio de Termux o systemd puede arrancar en cualquier cwd. Además el directorio se crea en cada request.

**Encargo.**
- Default determinista: `HOME/.cache/mini-control-termux`, y si no hay `HOME`, `std::env::temp_dir()`.
- Crear la estructura de caché al arrancar (en `main` o `Config::from_env`), no por request.
- Loguear con `tracing::info!` la ruta efectiva de caché al iniciar.
- Quitar el `create_dir_all` de `generate`.

**Archivos.** `backend/src/config.rs`, `backend/src/main.rs`, `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Ejecutar el binario desde otro directorio produce la misma ruta de caché.
- Al arrancar existen `cache_dir/thumbnails/`.
- El log muestra la ruta.
- `cargo check` limpio.

**Esfuerzo.** S.

### TH-04 · P0 · Frame representativo y flags de ffmpeg

**Problema.** `-ss 0.1` fijo puede devolver un frame negro (fade-in) o no devolver frame en videos de menos de 0.1s. Además se decodifica audio innecesariamente.

**Encargo.**
- Agregar `-an` y `-loglevel error` a la invocación de ffmpeg.
- Si no se genera salida, reintentar una vez con `-ss 0`.
- Mantener `-ss 0.1` como primer intento para no pagar el costo de buscar en el medio.
- No cambiar el contrato ni el tamaño de salida.

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Un video con fade-in inicial genera un frame no negro o, al menos, no falla.
- Un video de 0.05s genera thumbnail.
- Un video corrupto devuelve 503 sin dejar archivo en caché.

**Esfuerzo.** S.

### TH-05 · P1 · Single-flight

**Problema.** Dos requests simultáneos del mismo archivo pasan el `exists()` y generan el thumbnail dos veces. El semáforo limita concurrencia, no duplica trabajo.

**Encargo.**
- Agregar a `AppState` un `Mutex<HashMap<String, Arc<Notify>>>` (o `Arc<Mutex<()>>` por clave).
- Antes de generar: si la clave ya está en vuelo, esperar y volver a chequear `exists()`.
- Al terminar (éxito o error), notificar y quitar la entrada del mapa.

**Archivos.** `backend/src/state.rs`, `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Dos `curl` simultáneos del mismo video: uno genera, el otro espera y responde con el mismo ETag.
- Solo se lanza un proceso ffmpeg por clave.
- No hay deadlock si la generación falla.

**Esfuerzo.** M.

### TH-06 · P1 · Lectura de thumbnail sin bloquear el runtime

**Problema.** `response()` usa `std::fs::read` dentro de un handler async y bloquea el worker de Tokio.

**Encargo.**
- Reemplazar por `tokio::fs::read` o por `Body::from_stream(ReaderStream::new(File::open(...)))` con `Content-Length` desde `metadata`.
- Mantener `ETag`, `Cache-Control`, `304` y `Content-Type`.
- Agregar `X-Content-Type-Options: nosniff`.

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- `cargo check` limpio.
- Un thumbnail se sirve igual que antes (mismos bytes y headers).
- `304` sigue funcionando.

**Esfuerzo.** S.

### TH-07 · P1 · Caché negativa

**Problema.** Un video corrupto lanza ffmpeg en cada request porque nunca hay archivo de caché.

**Encargo.**
- Ante fallo determinista (comando ejecutado con error o sin salida), escribir un marcador `<hash>.fail` y responderlo durante 1 hora.
- Ante fallo transitorio (timeout o comando que no arranca), escribir `<hash>.retry` y responderlo durante 60 segundos.
- Invalidar el marcador igual que el thumbnail: la clave ya incluye mtime y size.
- La limpieza debe eliminar `.fail` y `.retry` vencidos.

**Implementación final.** `GenerationError::is_transient()` separa ambos casos. El detalle de un spawn fallido se loguea con `warn!` y al cliente se le devuelve un mensaje genérico.

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Dos requests de un video corrupto lanzan ffmpeg una sola vez.
- Editar el archivo (cambia mtime) fuerza un nuevo intento.
- La limpieza también elimina `.fail` viejos.

**Esfuerzo.** M.

### TH-08 · P1 · Enum `ThumbnailKind`

**Problema.** `kind: &str` viaja por rutas, `generate`, `run` y `accepts`. Un typo compila y falla en runtime. Las listas de extensiones están duplicadas.

**Encargo.**
- Definir `enum ThumbnailKind { Video, Image, Pdf }` con `from_extension()` y `from_str()`.
- Centralizar extensiones aceptadas y argumentos de comando por variante.
- Cambiar las firmas de `generate`, `run` y `accepts`.
- Las rutas siguen siendo las mismas; el path string solo se parsea una vez.

**Archivos.** `backend/src/modules/files/thumbnail.rs`, `backend/src/modules/files/routes.rs`

**Aceptación.**
- No queda ningún `&str` de tipo en la lógica de thumbnails.
- SVG, ICO y extensiones desconocidas devuelven 404.
- `cargo check` y `cargo clippy` limpios.

**Esfuerzo.** M.

### TH-09 · P1 · `thumbnail_type` en el listado

**Problema.** El frontend duplica el registro de extensiones (`frontend/src/utils/media.ts`) y el backend tiene el suyo. `.svg` y `.ico` figuran como imagen en el front pero no en el back; ya hay un parche (`isSvg`) y un request inútil para `.ico`.

**Encargo.**
- Agregar `thumbnail_type: Option<String>` a `FileEntry` en el backend, con valores `"video" | "image" | "pdf"`.
- Calcularlo con el mismo registro que usa el endpoint (TH-08).
- Actualizar `docs/api/FILES/FILES.yml`.
- En el frontend, usar `entry.thumbnail_type` para decidir si renderiza `<img>`; eliminar `isSvg` y la lista de extensiones para thumbnails.
- Mantener `getMediaType` para el resto de la UI (iconos, filtros, editor).

**Archivos.** `backend/src/modules/files/dto.rs`, `backend/src/modules/files/list.rs`, `backend/src/modules/files/thumbnail.rs`, `frontend/src/utils/api.ts`, `frontend/src/components/ui/media/media-thumbnail.tsx`, `docs/api/FILES/FILES.yml`

**Aceptación.**
- Ningún `.svg` ni `.ico` dispara request de thumbnail.
- Los tipos coinciden exactamente entre back y front.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** M.

### TH-10 · P1 · `content-visibility` / virtualización

**Problema.** `FILE_PAGE_SIZE = 400`: React monta hasta 400 `<img>` por página. `loading="lazy"` evita la descarga, pero el navegador igual procesa muchos nodos.

**Encargo.**
- Agregar `content-visibility: auto` y `contain-intrinsic-size` al contenedor de `FileItem` (clases Tailwind arbitrarias o clase en el CSS global).
- `list`: alto aproximado 60px; `grid`: alto aproximado 190px.
- Medir antes y después con una carpeta de 300+ archivos.
- Si la mejora es insuficiente, proponer virtualización real como ítem aparte; no implementarla en este ítem.

**Archivos.** `frontend/src/components/ui/files/file-item.tsx` (o el CSS global)

**Aceptación.**
- La lista scrollea igual de fluida.
- La memoria del proceso del navegador baja de forma medible.
- No hay saltos de layout al scrollear.

**Esfuerzo.** S.

### TH-11 · P1 · URL del backend por entorno

**Problema.** `next.config.ts` hardcodea `http://192.168.1.71:8080`.

**Encargo.**
- Leer `process.env.BACKEND_URL` con fallback `http://127.0.0.1:8080`.
- Documentar la variable en `README.md`.
- No cambiar el rewrite ni el resto de la configuración.

**Archivos.** `frontend/next.config.ts`, `README.md`

**Aceptación.**
- Sin `BACKEND_URL` funciona en local.
- Con `BACKEND_URL` apunta al host indicado.
- `npm run build` (o al menos `next build`) no falla por la config.

**Esfuerzo.** S.

### TH-12 · P2 · Configuración por entorno

**Problema.** Ancho (320), límite de caché (512 MB), concurrencia (2) y timeout (15s) están hardcodeados.

**Encargo.**
- Agregar a `Config`: `thumb_width`, `thumb_cache_limit_bytes`, `thumb_concurrency`, `thumb_timeout`.
- Leer `POCKET_THUMB_WIDTH`, `POCKET_THUMB_CACHE_MB`, `POCKET_THUMB_CONCURRENCY`, `POCKET_THUMB_TIMEOUT_SECS`.
- Validar rangos (ancho 64-1024, concurrencia 1-8, timeout 1-120).
- Usar esos valores en `AppState` y `thumbnail.rs`.
- Documentar en `README.md`.

**Archivos.** `backend/src/config.rs`, `backend/src/state.rs`, `backend/src/modules/files/thumbnail.rs`, `README.md`

**Aceptación.**
- Los defaults actuales se mantienen si no hay env.
- Valores inválidos fallan al arrancar con mensaje claro.
- Cambiar `POCKET_THUMB_WIDTH` cambia el tamaño real del JPEG.

**Esfuerzo.** S.

### TH-13 · P2 · LRU real o FIFO documentado

**Problema.** La limpieza ordena por mtime del archivo de caché, que es su fecha de creación. Un hit no lo actualiza, así que un thumb muy usado pero viejo se evicta primero.

**Encargo.** Elegir una:
- **Opción A (recomendada):** FIFO explícito. Renombrar la lógica a `prune_cache` y documentar en el código o README que es FIFO por creación.
- **Opción B:** LRU real. Actualizar el mtime en cada hit con `filetime`, pero solo si el archivo tiene más de 6 horas, para no escribir en cada request.

No mezclar ambas.

**Archivos.** `backend/src/modules/files/thumbnail.rs`, `README.md`

**Aceptación.**
- El comportamiento queda documentado.
- Si es LRU, un thumb usado con frecuencia sobrevive a thumbs nuevos no usados.
- La limpieza sigue respetando el límite de tamaño.

**Esfuerzo.** M.

### TH-14 · P2 · Limpieza de frontend

**Problema.** `containerRef` quedó sin uso tras eliminar el IntersectionObserver. `.ico` sigue generando un request que el backend rechaza.

**Encargo.**
- Quitar `useRef`, `containerRef` y el `ref` del `<span>` en `media-thumbnail.tsx`.
- Resolver `.ico` con TH-09. Si TH-09 no está listo, excluirlo junto con `.svg`.
- No cambiar estilos ni estructura.

**Archivos.** `frontend/src/components/ui/media/media-thumbnail.tsx`

**Aceptación.**
- No quedan imports ni variables sin uso.
- `npx tsc --noEmit` y `npm run lint` limpios.
- La UI no cambia visualmente.

**Esfuerzo.** S.

### TH-15 · P3 · Detalles finos

**Problema.** Varios detalles de calidad acumulados.

**Encargo.**
- `hash_key`: reemplazar los 32 `format!` por `std::fmt::Write` con `write!` o el crate `hex`.
- `response`: pasar `&thumbnail.etag` en lugar de clonarlo.
- `cleanup`: reutilizar el tamaño obtenido en el `read_dir` (ver TH-02).
- Agregar `tracing::info!` en cache miss con `kind`, duración y resultado; `debug!` en cache hit.
- Documentar los tres endpoints en `docs/api/FILES/THUMBNAIL.yml`.
- Actualizar la lista de endpoints de `app.rs`.

**Archivos.** `backend/src/modules/files/thumbnail.rs`, `backend/src/app.rs`, `docs/api/FILES/THUMBNAIL.yml`

**Aceptación.**
- No hay `format!` por byte.
- El log permite distinguir hit, miss y fallo.
- La documentación lista los tres endpoints y los códigos de respuesta.

**Esfuerzo.** S.

### TH-16 · P0 · Thumbnail bloquea symlinks fuera del root

**Problema.** `thumbnail::generate` recibe la ruta resuelta sin canonicalizar. Un symlink dentro de `POCKET_ROOT` que apunte a un `.png`, `.jpg`, `.mp4` o `.pdf` externo permite generar su thumbnail y leer contenido fuera del root. `download` y `list` ya canonicalizan y rechazan con 403; el endpoint de thumbnail no.

**Encargo.**
- Canonicalizar la ruta real al inicio de `generate`.
- Rechazar con `AppError::Forbidden` si el destino canónico no empieza por `state.root()`.
- Usar la ruta canónica para metadata, clave de caché y comando de ffmpeg/pdftoppm.
- Mantener funcionando los symlinks internos que resuelven dentro del root.

**Archivos.** `backend/src/modules/files/thumbnail.rs`

**Aceptación.**
- Symlink dentro del root apuntando afuera -> 403 y no se ejecuta ffmpeg.
- Symlink dentro del root apuntando a un archivo interno -> 200.
- `cargo test` y `cargo clippy` sin warnings nuevos.
- Regresión: 200/304/404/503 y no-upscaling intactos.

**Esfuerzo.** S.

### TH-17 · P2 · Frescura de la caché del navegador

**Problema.** Con `Cache-Control: public, max-age=86400` la URL del thumbnail no cambia cuando el archivo cambia, así que el navegador puede mostrar la imagen vieja hasta 24 h aunque el ETag sea distinto.

**Encargo.**
- Añadir a la URL un parámetro de versión `v=<modified>-<size>` en el frontend.
- Reiniciar el estado de fallo cuando cambia la versión.
- Mantener el `max-age` largo para las URLs ya versionadas.

**Archivos.** `frontend/src/components/ui/media/media-thumbnail.tsx`

**Aceptación.**
- Editar un archivo cambia la URL del thumbnail y fuerza una request nueva.
- Un fallo de carga se reintenta cuando el archivo cambia.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S.

## Ejecución por olas

### Ola 1 — Correctitud y arranque

| Agente | Ítems | Archivos | Paralelizable |
| --- | --- | --- | --- |
| Backend A | TH-03 | `config.rs`, `main.rs` | Sí |
| Backend B | TH-01, TH-02, TH-04, TH-06, quitar `create_dir_all` por request | `thumbnail.rs` | Sí |
| Frontend A | TH-10, TH-11, TH-14 | `file-item.tsx`, `media-thumbnail.tsx`, `next.config.ts`, `README.md` | Sí |

Los tres agentes tocan archivos distintos, así que pueden correr en paralelo. TH-03 crea el directorio desde `main`; Backend B solo elimina la creación por request. No hay conflicto.

### Ola 2 — Trabajo duplicado, caché negativa y config

| Agente | Ítems | Archivos | Depende de |
| --- | --- | --- | --- |
| Backend C | TH-05, TH-07, TH-12, TH-13 | `thumbnail.rs`, `state.rs`, `config.rs`, `README.md` | Ola 1 |

Un solo agente porque todos los ítems terminan tocando `thumbnail.rs`. Aplicar en este orden: TH-12 (config) → TH-05 (single-flight) → TH-07 (caché negativa) → TH-13 (limpieza). Después de cada uno, `cargo check`.

Estado real: TH-05 y TH-07 ya están aplicados. TH-12 y TH-13 quedaron en el Prompt 5 del Anexo B, que corre después del Prompt 4 porque ambos tocan `thumbnail.rs`.

### Ola 3 — Refactor y contrato

| Agente | Ítems | Archivos | Depende de |
| --- | --- | --- | --- |
| Backend D | TH-08, TH-09 (backend), TH-15 | `thumbnail.rs`, `routes.rs`, `dto.rs`, `list.rs`, `app.rs`, `docs/api/FILES/` | Ola 2 |
| Frontend B | TH-09 (consumo) | `utils/api.ts`, `media-thumbnail.tsx` | Backend D |

TH-09 es el único ítem con dependencia estricta entre agentes: Backend D entrega el campo y Frontend B lo consume. No lanzarlos en paralelo; esperar el contrato.

Estado real: TH-08 y TH-09 backend son el Prompt 4; TH-15 quedó con TH-12/TH-13 en el Prompt 5; TH-09 consumo es el Prompt 6. Orden: 4 → 5 y 6 (5 y 6 pueden ir en paralelo).

### Ola 4 — Integración

- Verificación completa.
- Medición de RAM y CPU antes/después.
- Actualización de este documento con resultados.

### Grafo de dependencias

```text
TH-01 ──> TH-05 ──> TH-08 ──> TH-09
   │         │
   └──> TH-07 ┘

TH-02 ──> TH-13

TH-03 ──> TH-12

TH-04, TH-06, TH-10, TH-11, TH-14  (independientes)
```

## Verificación

### Backend

```bash
cd backend
cargo check
cargo clippy --all-targets
```

```bash
curl -sD - -o /tmp/t.jpg 'http://127.0.0.1:8080/api/files/thumbnail/video?path=<video>'
curl -sD - -o /dev/null -H 'If-None-Match: "<etag>"' 'http://127.0.0.1:8080/api/files/thumbnail/video?path=<video>'
curl -sD - -o /dev/null 'http://127.0.0.1:8080/api/files/thumbnail/image?path=<archivo.svg>'
curl -sD - -o /dev/null 'http://127.0.0.1:8080/api/files/thumbnail/image?path=/etc/passwd'
```

Casos:
- Video válido: 200, `image/jpeg`, `ETag`, `Cache-Control`.
- Segundo request: revalidación 304.
- SVG e ICO: 404 sin lanzar ffmpeg.
- Path fuera del root: 400.
- Video corrupto: 503 la primera vez, respuesta rápida la segunda (TH-07).
- Dos requests simultáneos del mismo video: un solo proceso ffmpeg (TH-05).
- Timeout: no queda `.jpg` ni `.tmp` (TH-01).

### Frontend

```bash
cd frontend
npx tsc --noEmit
npm run lint
```

Casos:
- Carpeta con 300+ archivos: scroll fluido, memoria estable (TH-10).
- SVG e ICO muestran ícono sin request de red (TH-09, TH-14).
- Cambiar `BACKEND_URL` redirige el rewrite (TH-11).

### Medición de impacto

- Servidor: `top` o `htop` durante un scroll de una carpeta con muchos videos. Comparar CPU antes/después de TH-02 y TH-05.
- Navegador: DevTools → Memory → comparar heap antes/después de TH-10. En Android, `adb shell dumpsys meminfo <package>`.
- Caché: `du -sh ~/.cache/mini-control-termux/thumbnails` y contar archivos.

## Decisiones abiertas

| Decisión | Default propuesto | Cuándo revisar |
| --- | --- | --- |
| Ancho único o `srcSet` | 320 px único | Después de TH-10 |
| LRU o FIFO | FIFO documentado | TH-13 |
| TTL de caché negativa | 1 hora deterministas / 60 s transitorios | TH-07 |
| Nombre del campo | `thumbnail_type` | TH-09 |
| Concurrencia | 2 | TH-12 |
| Timeout | 15 s | TH-12 |
| Límite de caché | 512 MB | TH-12 |

## Tablero

| ID | Estado | Agente | Notas |
| --- | --- | --- | --- |
| TH-01 | Hecho | Ola 1 | tmp + rename verificado, sin residuos |
| TH-02 | Hecho | Ola 1 + review | poda al arrancar y cada 10 min, fuera del request |
| TH-03 | Hecho | Ola 1 + review | log de rutas agregado |
| TH-04 | Hecho | Ola 1 + review | reintento solo ante falta de salida |
| TH-05 | Hecho | review | single-flight con guard Drop, 6 paralelos -> 1 ffmpeg |
| TH-06 | Hecho | Ola 1 | streaming + nosniff |
| TH-07 | Hecho | review | deterministas 1h, transitorios 60s |
| TH-08 | Hecho | Olas 2-3 | enum ThumbnailKind |
| TH-09 | Hecho | Olas 2-3 | thumbnail_type en listado y frontend |
| TH-10 | Hecho | Ola 1 | content-visibility inline |
| TH-11 | Hecho | Ola 1 | BACKEND_URL |
| TH-12 | Hecho | Olas 2-3 | POCKET_THUMB_* con validación |
| TH-13 | Hecho | Olas 2-3 | FIFO documentado y poda periódica |
| TH-14 | Hecho | Ola 1 | containerRef fuera, svg/ico sin request |
| TH-15 | Hecho | Olas 2-3 | hex, ETag sin clone, logs y THUMBNAIL.yml |
| TH-16 | Hecho | Fix symlink | canonicalize + 403 fuera del root |
| TH-17 | Hecho | Cache freshness | URL con `v=<modified>-<size>` |

## Historial

- 2026-12-09: corregido `-update 1` para ffmpeg 7.x, creación del directorio de caché y captura de `stderr`.
- 2026-12-09: Ola 1 revisada. Aplicados TH-05 (single-flight), TH-07 (caché negativa), log de TH-03 y reintento acotado de TH-04. Pruebas: 6 requests paralelos generan 1 sola invocación de ffmpeg; el segundo request de un video corrupto responde en ~1 ms gracias al marcador `.fail`.
- 2026-12-10: Olas 2-3 completadas (TH-08, TH-09, TH-12, TH-13, TH-15). Revisión de lógica: la caché negativa separa fallos deterministas (1 h) de transitorios (60 s), la poda corre al arrancar y cada 10 minutos en background, y el single-flight limpia su mapa con un guard `Drop` para no filtrar entradas cuando el cliente corta la conexión.
- 2026-12-10: Hallazgos 4-7 aplicados. Los thumbnails ya no se amplían (`scale=min(iw,width):-2`), `from_extension` compara sin asignar y `thumbnail_type` usa `&'static str`, la apertura del JPEG es asíncrona y `If-None-Match` soporta listas, validadores débiles y `*`.
- 2026-12-11: TTL de `.fail`, `.retry`, `.tmp` e intervalo de poda configurables por env. Tests del contrato HTTP (200/304/404/503, ETag, Cache-Control, Content-Length y no-upscaling) en `thumbnail.rs`; 29 tests en total. `docs/plan-thumbnails.md` queda sin trackear.
- 2026-12-11: TH-16 aplicado. `thumbnail::generate` canonicaliza el path y rechaza con 403 si queda fuera del root, igual que download/list. Prueba real: symlink externo 403 sin generar caché, symlink interno 200; regresión 200/304/404/503 intacta. 31 tests.
- 2026-12-11: TH-17 aplicado. El frontend añade `v=<modified>-<size>` a la URL del thumbnail y reinicia el fallo al cambiar la versión. Añadidos `scripts/check.sh` y CI; clippy queda en cero con `-D warnings`. `cargo test` 31/31, `tsc` y `eslint` limpios.

## Anexo A — Prompts de la Ola 1

Cada prompt es autónomo: incluye alcance, requisitos, aceptación y reporte esperado. Se pueden lanzar en paralelo porque tocan archivos distintos.

**Secuencia de prueba:** Backend B puede compilar solo, pero para probar en runtime necesita que Backend A haya creado el directorio al arrancar. Frontend A es independiente. Si querés cero riesgo, mergeá Backend A y Backend B juntos antes de levantar el servidor.

### Prompt 1 — Backend A (TH-03)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en backend/src/config.rs.
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (sección TH-03), backend/src/config.rs, backend/src/main.rs y backend/src/modules/files/thumbnail.rs.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo (TH-03): que el directorio de caché sea determinista y exista antes de la primera request.

Requisitos:
- Default de cache_dir: $HOME/.cache/mini-control-termux. Si HOME no existe, std::env::temp_dir().join("mini-control-termux"). Nunca una ruta relativa.
- POCKET_CACHE_DIR sigue teniendo prioridad sobre el default.
- En Config::from_env, después de resolver cache_dir, crear cache_dir/thumbnails con std::fs::create_dir_all. Si falla, devolver el error con contexto.
- Loguear con tracing::info! la ruta absoluta de cache_dir y la de cache_dir/thumbnails.
- No cambiar el contrato HTTP, ni thumbnail.rs, ni main.rs.

Aceptación:
- Ejecutar el binario desde /tmp y desde backend/ produce la misma ruta de caché.
- Al arrancar existen cache_dir y cache_dir/thumbnails.
- cargo check limpio.
- Reportar: archivos tocados, comandos ejecutados, ruta logueada.
```

### Prompt 2 — Backend B (TH-01, TH-02, TH-04, TH-06)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en backend/src/modules/files/thumbnail.rs.
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (secciones TH-01, TH-02, TH-04, TH-06), backend/src/modules/files/thumbnail.rs y backend/src/modules/files/download.rs.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo: aplicar cuatro mejoras sin cambiar el contrato HTTP ni el formato de la respuesta.

1) TH-01 Escritura atómica
- Generar en <hash>.jpg.tmp y renombrar a <hash>.jpg con tokio::fs::rename.
- Para PDF, usar prefijo <hash>.tmp con pdftoppm -singlefile y renombrar al final.
- Si la generación falla o expira, borrar el temporal.

2) TH-02 Limpieza fuera del camino crítico
- Sacar cleanup del await del handler: tokio::spawn o un AtomicU64 que dispare cada N generaciones.
- No borrar archivos con mtime menor a 60 segundos.
- Usar entry.metadata() del read_dir y reutilizar el tamaño; evitar metadata duplicada.
- Ignorar errores de limpieza sin afectar la respuesta.

3) TH-04 Frame representativo
- Agregar -an y -loglevel error a la invocación de ffmpeg.
- Si el primer intento no produce salida, reintentar una vez con -ss 0.
- Mantener width 320, q:v 5, -threads 1 y -update 1.

4) TH-06 Lectura sin bloquear
- Reemplazar std::fs::read por tokio::fs::read, o servir con Body::from_stream(ReaderStream::new(File::open(...))) y Content-Length desde metadata.
- Mantener ETag, 304, Cache-Control y Content-Type.
- Agregar X-Content-Type-Options: nosniff.

5) Quitar el tokio::fs::create_dir_all de generate. El directorio lo crea el arranque (lo resuelve Backend A).

No cambies la resolución del path, los nombres de las rutas ni las firmas que usa routes.rs.

Aceptación:
- cargo check y cargo clippy --all-targets limpios.
- curl: 200 con image/jpeg; segundo request con If-None-Match -> 304; video corrupto -> 503 sin dejar .jpg ni .tmp; timeout sin residuos.
- Un video de 0.05s genera thumbnail.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 3 — Frontend A (TH-10, TH-11, TH-14)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/files/file-item.tsx
- frontend/src/components/ui/media/media-thumbnail.tsx
- frontend/next.config.ts
- frontend/src/app/globals.css
- README.md
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (secciones TH-10, TH-11, TH-14) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) TH-10 content-visibility
- En el contenedor raíz de FileItem, agregar content-visibility: auto y contain-intrinsic-size.
- viewMode "list": contain-intrinsic-size auto 60px.
- viewMode "grid": contain-intrinsic-size auto 200px.
- Implementarlo con una clase en globals.css o con style inline; no romper el layout ni el drag and drop.
- No implementar virtualización en este ítem.

2) TH-14 limpieza del frontend
- En media-thumbnail.tsx, quitar useRef, containerRef y el ref del <span>.
- Tratar .svg y .ico como no-media: mostrar el ícono sin hacer request de thumbnail.
- Mantener el resto de estilos, el overlay de video y la lógica de fallback.

3) TH-11 URL del backend
- En next.config.ts, el destination del rewrite usa process.env.BACKEND_URL ?? "http://127.0.0.1:8080".
- Documentar BACKEND_URL en README.md.

Aceptación:
- npx tsc --noEmit limpio.
- npm run lint limpio.
- La UI no cambia visualmente; SVG e ICO muestran ícono sin request.
- Reportar: archivos tocados, comandos y resultados.
```

## Anexo B — Prompts de la Ola 2 y 3

TH-05 y TH-07 se resolvieron en la revisión de la Ola 1. El trabajo restante quedó reagrupado en tres prompts. El orden no es opcional: **Prompt 4 primero**; después **Prompt 5 y Prompt 6 en paralelo** (tocan archivos distintos entre sí).

```text
Prompt 4 (Backend C)  ──>  Prompt 5 (Backend D)
                      └──>  Prompt 6 (Frontend B)
```

Los prompts 5 y 6 no deben arrancar hasta que el 4 esté aplicado y `cargo check` pase, porque el 5 reutiliza el enum y el 6 consume el campo que entrega el 4.

### Prompt 4 — Backend C (TH-08, TH-09 backend)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- backend/src/modules/files/thumbnail.rs
- backend/src/modules/files/routes.rs
- backend/src/modules/files/dto.rs
- backend/src/modules/files/list.rs
- docs/api/FILES/FILES.yml
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (secciones TH-08 y TH-09) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Contexto: el proyecto ya tiene single-flight y caché negativa (TH-05, TH-07). No los modifiques.
Hoy `kind: &str` viaja por `routes.rs`, `generate`, `render`, `run` y `accepts`.

1) TH-08 enum ThumbnailKind
- Definir en thumbnail.rs `pub(super) enum ThumbnailKind { Video, Image, Pdf }`.
- Implementar `from_extension(extension: Option<&str>) -> Option<Self>` que centralice las listas VIDEO_EXTENSIONS, IMAGE_EXTENSIONS y PDF_EXTENSIONS (normalizando a minúsculas).
- Implementar un identificador estable para logs y para el campo del listado, por ejemplo `as_str(self) -> &'static str` con "video" | "image" | "pdf".
- Cambiar las firmas de `generate`, `render_cached`, `render`, `run` y `accepts` para recibir `ThumbnailKind` en lugar de `&str`. Dentro de `run`, reemplazar los `if kind == "pdf"` por `match` sobre la variante.
- En routes.rs, cada handler pasa su variante directamente (`ThumbnailKind::Video`, `ThumbnailKind::Image`, `ThumbnailKind::Pdf`). No parsear el string en cada request.
- El enum y `from_extension` deben ser visibles desde `list.rs` (por ejemplo `pub(super)`), porque TH-09 los reutiliza.

2) TH-09 thumbnail_type en el listado (solo backend)
- Agregar `pub(super) thumbnail_type: Option<String>` a `FileEntry` en dto.rs y a `DirEntry` en list.rs.
- En `list::describe`, calcularlo solo si `is_dir == false`: `ThumbnailKind::from_extension(path.extension().and_then(|ext| ext.to_str())).map(|kind| kind.as_str().to_string())`.
- Para directorios el valor debe ser `None`.
- Actualizar el `impl From<list::DirEntry> for FileEntry` para copiar el campo.
- Actualizar docs/api/FILES/FILES.yml documentando el nuevo campo de respuesta `thumbnail_type` con valores "video" | "image" | "pdf" | null. Mantené el formato existente del archivo.

Aceptación:
- No queda ningún `&str` de tipo en la lógica de thumbnails.
- `.svg`, `.ico` y extensiones desconocidas siguen devolviendo 404 en los endpoints de thumbnail.
- `GET /api/files` devuelve `thumbnail_type` coherente: mp4 -> "video", jpg/png -> "image", pdf -> "pdf", svg/ico -> null, directorios -> null.
- cargo check limpio.
- cargo clippy --all-targets sin warnings nuevos en los archivos tocados.
- Reportar: archivos tocados, comandos y resultados, y un ejemplo de respuesta de /api/files con y sin thumbnail_type.
```

### Prompt 5 — Backend D (TH-12, TH-13, TH-15)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- backend/src/config.rs
- backend/src/state.rs
- backend/src/modules/files/thumbnail.rs
- backend/src/app.rs
- docs/api/FILES/THUMBNAIL.yml (nuevo)
- README.md
Requisito: el Prompt 4 ya debe estar aplicado (enum ThumbnailKind y thumbnail_type). No modifiques routes.rs, dto.rs ni list.rs.
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (secciones TH-12, TH-13 y TH-15) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) TH-12 configuración por entorno
- Agregar a Config: `thumb_width: u32`, `thumb_cache_limit_bytes: u64`, `thumb_concurrency: usize`, `thumb_timeout: Duration`.
- Leer y validar:
  - POCKET_THUMB_WIDTH, default 320, rango 64..=1024.
  - POCKET_THUMB_CACHE_MB, default 512, rango 1..=10240; convertir a bytes.
  - POCKET_THUMB_CONCURRENCY, default 2, rango 1..=8.
  - POCKET_THUMB_TIMEOUT_SECS, default 15, rango 1..=120.
- Un valor inválido o fuera de rango debe fallar al arrancar con un mensaje claro que nombre la variable (usar bail/with_context como el resto de Config).
- En state.rs, el semáforo de thumbnails debe usar `config.thumb_concurrency`.
- En thumbnail.rs, reemplazar los usos de THUMBNAIL_WIDTH, THUMBNAIL_CACHE_LIMIT_BYTES y THUMBNAIL_TIMEOUT por los valores de `state.config()`.
  - El ancho debe entrar en la clave de caché (ya está en key_input) y en los comandos: `scale={width}:-2` en ffmpeg y `-scale-to {width}` en pdftoppm.
  - El timeout debe aplicarse a la invocación de ambos comandos.
  - `run` no recibe `state`; pasale width y timeout como parámetros (o un struct de opciones) desde `render_cached`.
- Mantener los defaults actuales cuando no hay variables definidas.

2) TH-13 FIFO documentado
- Renombrar la función `cleanup` a `prune_cache`.
- El comportamiento es FIFO por fecha de creación del archivo de caché (mtime del `.jpg`). No implementes LRU.
- Documentar en README.md que la poda es FIFO por creación y que un hit no renueva la entrada.

3) TH-15 detalles finos
- `hash_key`: eliminar los `format!` por byte; usar `std::fmt::Write` con `write!` o el crate `hex`.
- En `response`, pasar el ETag por referencia en lugar de clonarlo.
- En `prune_cache`, reutilizar el tamaño obtenido en el `read_dir` en lugar de volver a pedir metadata cuando ya se tiene.
- Logs: `debug!` en cache hit y `info!` en cache miss con kind, duración y resultado (ok/error). No loguear en cada request de revalidación 304.
- Crear `docs/api/FILES/THUMBNAIL.yml` documentando los tres endpoints (`/api/files/thumbnail/video`, `/image`, `/pdf`) con query `path`, respuesta 200 image/jpeg, 304 con If-None-Match, 404 extensión no soportada, 400 path inválido, 503 fallo de generación.
- Revisar la lista de endpoints de app.rs; ya incluye los tres de thumbnail, dejarla coherente si cambia algún texto.

4) README
- Documentar POCKET_THUMB_WIDTH, POCKET_THUMB_CACHE_MB, POCKET_THUMB_CONCURRENCY y POCKET_THUMB_TIMEOUT_SECS con sus defaults y rangos.
- Documentar la poda FIFO.

Aceptación:
- Sin variables de entorno, los defaults son los actuales (320 px, 512 MB, 2, 15 s).
- Un valor inválido (por ejemplo POCKET_THUMB_WIDTH=10) impide arrancar con mensaje claro.
- Cambiar POCKET_THUMB_WIDTH cambia el ancho real del JPEG generado.
- No queda `format!` por byte en hash_key.
- Los logs permiten distinguir hit, miss y fallo.
- docs/api/FILES/THUMBNAIL.yml existe y lista los tres endpoints.
- cargo check limpio.
- cargo clippy --all-targets sin warnings nuevos en los archivos tocados.
- Reportar: archivos tocados, comandos y resultados, y una prueba de ancho configurable (por ejemplo POCKET_THUMB_WIDTH=160 -> JPEG de 160 px).
```

### Prompt 6 — Frontend B (TH-09 consumo)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/utils/api.ts
- frontend/src/components/ui/media/media-thumbnail.tsx
Requisito: el Prompt 4 ya debe estar aplicado y `GET /api/files` debe devolver thumbnail_type.
Antes de tocar, leé AGENTS.md, docs/plan-thumbnails.md (sección TH-09) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) utils/api.ts
- Agregar a FileEntry: `thumbnail_type: "video" | "image" | "pdf" | null;`.

2) media-thumbnail.tsx
- Usar `entry.thumbnail_type` para decidir si renderiza thumbnail: es media solo si el valor es "video", "image" o "pdf".
- Eliminar el chequeo por extensión (`isNonThumbnail`, `name.endsWith(".svg")`, `name.endsWith(".ico")`) y el uso de `getMediaType` para esta decisión.
- Mantener `getFileIcon` para el ícono y el resto de la estructura, estilos y fallback.
- Un `thumbnail_type` null o desconocido debe mostrar el ícono sin hacer request.

Aceptación:
- SVG e ICO muestran ícono sin request de thumbnail (el backend ya devuelve null para ellos).
- El componente no decide el tipo por extensión.
- npx tsc --noEmit limpio.
- npm run lint limpio.
- Reportar: archivos tocados, comandos y resultados.
```
