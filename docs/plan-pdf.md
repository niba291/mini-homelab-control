# Plan de mejoras — Visor y thumbnails de PDF

Estado actual: el visor abre el PDF con `react-pdf` y renderiza los thumbnails de página en el cliente con `<Page>`. Eso mantiene en memoria los recursos de pdf.js de cada página visitada y crea un componente por página. El backend ya sirve el thumbnail de la primera página como JPEG; el visor es la excepción.

- Fecha: 2026-12-11
- Alcance: `backend/src/modules/files/`, `frontend/src/components/ui/pdf/`, `frontend/src/components/ui/media/`, `frontend/src/utils/`, `docs/api/FILES/`, `README.md`
- Regla del repo: sin comentarios en el código, sin commits. Los commits los hace el humano al revisar.

## Cómo usar este plan

1. Elegí una ola de la sección **Ejecución por olas**.
2. Asigná un agente por fila de la tabla de la ola.
3. Pasale al agente el prompt correspondiente del **Anexo B**.
4. El agente reporta archivos tocados, comandos y resultados. No commitea.
5. Revisá el diff, corré `./scripts/check.sh` y marcá el ítem como `Hecho` en el tablero.
6. No avances a la ola siguiente hasta que la anterior esté en verde.

### Reglas para los agentes

- No hacer commits.
- No agregar comentarios en el código.
- No cambiar el contrato HTTP sin actualizar `docs/api/FILES/`.
- No tocar archivos fuera del alcance del ítem.
- Un solo agente por archivo a la vez. Si dos ítems comparten archivo, se hacen en secuencia dentro del mismo agente.
- Reportar archivos tocados, comandos ejecutados y resultados.

### Contrato HTTP vigente

```text
GET /api/files/thumbnail/pdf?path=<ruta visible>[&page=<n>]

200 image/jpeg
304 si If-None-Match coincide con el ETag
400 path inválido o page inválida
403 el path canónico queda fuera de POCKET_ROOT
404 no existe, no es archivo o extensión no soportada
503 falla la generación

page: opcional, default 1, solo para PDF, entero >= 1.

GET /api/files/content?path=<ruta visible>[&v=<versión>]

200 application/octet-stream o el MIME del archivo
206 cuando llega Range
304 cuando If-None-Match coincide con el ETag
```

## Clasificación de criticidad

| Nivel | Significado | Criterio de salida |
| --- | --- | --- |
| P0 | Bloqueante | Memoria o correctitud visible en el uso normal. Se corrige antes de cerrar la feature. |
| P1 | Importante | Impacto directo en red, RAM o trabajo duplicado. Próxima iteración. |
| P2 | Deuda | Calidad, robustez y UX. Backlog planificado. |
| P3 | Opcional | Mejoras sin impacto funcional inmediato. |

## Resumen

| ID | Ítem | Criticidad | Área | Esfuerzo | Depende de |
| --- | --- | --- | --- | --- | --- |
| PDF-01 | Miniaturas de página en el backend y `<img>` en la tira | P0 | Backend + Frontend | M | — |
| PDF-02 | Tope de `devicePixelRatio` y del canvas del visor | P0 | Frontend | S | — |
| PDF-03 | `disableAutoFetch` y `isEvalSupported: false` | P1 | Frontend | S | — |
| PDF-04 | Caché del contenido (ETag/304 + versión) | P1 | Backend + Frontend | M | — |
| PDF-05 | `content-visibility` en la tira de miniaturas | P1 | Frontend | S | PDF-01 |
| PDF-06 | Ancho consistente en `pdftoppm` | P2 | Backend | S | PDF-01 |
| PDF-07 | Errores y reintento de documento/página | P2 | Frontend | S-M | PDF-01 |
| PDF-08 | Ir a página y accesibilidad del toolbar | P2 | Frontend | S | — |
| PDF-09 | Capa de texto (selección y copia) | P3 | Frontend | M | PDF-01, PDF-02 |
| PDF-10 | cmaps y fuentes estándar self-hosted | P3 | Frontend | M | PDF-03 |
| PDF-11 | Limpieza y hardening menor | P3 | Frontend | S | PDF-01, PDF-02, PDF-03 |

## Detalle por ítem

### PDF-01 · P0 · Miniaturas de página en el backend

**Problema.** `pdf-thumbnail.tsx` monta un `<Page width={64}>` por miniatura visible. Cada página renderizada deja un `PDFPageProxy` en el caché de pdf.js (`#pagePromises`) y un `ResourceCache` por documento en react-pdf. `page.cleanup()` se llama al empezar el siguiente render, no al desmontar, así que los operator lists de las páginas visitadas se acumulan. Además se crea un componente por página (un PDF de 800 páginas crea 800 botones y 800 efectos).

**Encargo.**

Backend:
- Agregar `ThumbnailQuery { path: Option<String>, page: Option<u32> }` en `dto.rs`; no reutilizar `PathQuery` para no arrastrar `page` a los demás endpoints.
- Usar `ThumbnailQuery` en `thumbnail_video`, `thumbnail_image` y `thumbnail_pdf`.
- Pasar `page` a `thumbnail::generate`; para `Video` e `Image` ignorarlo.
- Validar: `page` default `1`; `0` o `> 100_000` -> `AppError::BadRequest`.
- Pasar a `cache_key` un `Option<u32>` ya normalizado: `Some(page)` solo para PDF con `page > 1`, `None` para el resto. Así la página 1 sigue compartiendo el thumbnail del listado y no se invalida la caché existente.
- En la rama PDF de `run`, usar `-f {page} -l {page}`.
- Actualizar los tests que llaman a `generate` y agregar uno de contrato para `page=0` -> 400 y otro para que `cache_key` cambie entre página 1 y 2.

Frontend:
- En `media-viewer.tsx`, pasar `filePath={entry.path}` y `version` a `PdfViewer`. Extraer el cálculo de versión (`<modified>-<size>`) a `utils/media.ts` y reutilizarlo en `media-thumbnail.tsx` y `media-viewer.tsx`.
- `PdfViewer` recibe `filePath` y `version` y los pasa a `PdfThumbnailList`.
- En `pdf-thumbnail.tsx`, reemplazar `<Page>` por `<img src={...} loading="lazy">` contra `/api/files/thumbnail/pdf?path=...&page=N&v=...`.
- Mantener el IntersectionObserver compartido para no pedir páginas fuera de pantalla; el `<img>` reemplaza al `<Page>`.
- Estado de fallo local: si la imagen falla, mostrar el ícono y reintentar cuando cambie la versión.
- Eliminar el import de `Page`, `THUMBNAIL_WIDTH` y el `canvasBackground` del thumbnail.

**Archivos.** `backend/src/modules/files/dto.rs`, `backend/src/modules/files/routes.rs`, `backend/src/modules/files/thumbnail.rs`, `docs/api/FILES/THUMBNAIL.yml`, `frontend/src/components/ui/media/media-viewer.tsx`, `frontend/src/components/ui/media/media-thumbnail.tsx`, `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `frontend/src/components/ui/pdf/pdf-thumbnail.tsx`, `frontend/src/utils/media.ts`

**Aceptación.**
- `GET /api/files/thumbnail/pdf?path=<pdf>&page=3` devuelve la página 3; sin `page` devuelve la 1.
- `page=0` devuelve 400 y no genera archivos de caché.
- Dos páginas distintas generan dos archivos de caché distintos.
- La tira de miniaturas ya no importa `<Page>` ni dispara renders de pdf.js.
- Un PDF de 200+ páginas no hace crecer el caché de páginas de pdf.js al recorrer la tira.
- `./scripts/check.sh` pasa.

**Esfuerzo.** M.

### PDF-02 · P0 · Tope de `devicePixelRatio` y del canvas

**Problema.** El `<Page>` principal usa `devicePixelRatio` por defecto (`window.devicePixelRatio`) y `scale={zoom}` hasta 2.5 con `pageWidth` hasta 1100. En un portátil Retina puede ser un canvas de ~5500×7800 px y en DPR 3 se acerca a los límites de canvas de Safari/iOS, que pueden dejar la página en blanco.

**Encargo.**
- Calcular un `devicePixelRatio` efectivo para el `<Page>` principal y pasarlo por prop.
- Tope duro: `min(window.devicePixelRatio, 2)`.
- Tope por lado y por área: no superar 4096 px por lado ni 16 Mpx de área, usando `pageWidth * zoom` y `pageRatio` (fallback 1.4 antes de cargar la página).
- Agregar las constantes a `pdf-constants.ts`.
- No cambiar el zoom visible ni la lógica de auto-fit.

**Archivos.** `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `frontend/src/components/ui/pdf/pdf-constants.ts`

**Aceptación.**
- Con zoom 250 % y DPR 3 emulado, el canvas no supera los topes y la página se ve.
- La página no sale en blanco en un viewport HiDPI.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S.

### PDF-03 · P1 · `disableAutoFetch` y `isEvalSupported`

**Problema.** pdf.js puede descargar el archivo completo en segundo plano después de la primera petición por rangos. En un PDF grande eso suma red y memoria en el móvil. Además el worker evalúa código por defecto.

**Encargo.**
- Crear un objeto de opciones memoizado y pasarlo a `<Document options={...}>`.
- Opciones: `disableAutoFetch: true`, `isEvalSupported: false`.
- No cambiar el worker ni el resto de la configuración.
- Verificar que el backend sigue sirviendo `Range` y que el documento abre igual.

**Archivos.** `frontend/src/components/ui/pdf/pdf-viewer.tsx`

**Aceptación.**
- En DevTools → Network, al abrir un PDF grande no se descarga el archivo completo; solo los rangos necesarios.
- El documento abre y navega igual.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S.

### PDF-04 · P1 · Caché del contenido

**Problema.** `/api/files/content` no envía `ETag` ni `Cache-Control`. Reabrir el mismo PDF lo vuelve a descargar y pdf.js no puede revalidar.

**Encargo.**

Backend:
- Agregar `etag: String` a `DownloadOutcome`, calculado con SHA-256 de path canónico + mtime en nanosegundos + tamaño.
- En `download_file`, enviar `ETag` y `Cache-Control: private, max-age=86400`.
- Evaluar `If-None-Match` antes que `Range`: si coincide, responder `304` con `ETag` y `Cache-Control` (sin cuerpo).
- Si no coincide, procesar `Range` -> `206` y mantener `Accept-Ranges: bytes`.
- Si hay `Range` e `If-Range` no coincide, responder `200` completo.
- Extraer o duplicar el comparador de `If-None-Match` que ya usa `thumbnail.rs`.
- Actualizar `docs/api/FILES/DOWNLOAD FILE.yml`.

Frontend:
- Añadir `v=<modified>-<size>` a `contentUrl` en `media-viewer.tsx` para que un archivo editado use una URL nueva.
- Mantener el mismo `v` para visor, imagen, audio y video.

**Archivos.** `backend/src/modules/files/download.rs`, `backend/src/modules/files/routes.rs`, `docs/api/FILES/DOWNLOAD FILE.yml`, `frontend/src/components/ui/media/media-viewer.tsx`

**Aceptación.**
- Primer `GET`: 200 con `ETag` y `Cache-Control`.
- Segundo `GET` con `If-None-Match`: 304 sin cuerpo.
- `Range: bytes=0-99`: 206 con `Content-Range`.
- Editar el archivo cambia el `ETag` y la URL del frontend.
- `./scripts/check.sh` pasa.

**Esfuerzo.** M.

### PDF-05 · P1 · `content-visibility` en la tira

**Problema.** Aun con `<img>`, un PDF de 800 páginas crea 800 botones y 800 registros en el observer. `content-visibility: auto` evita que el navegador calcule layout y pintado de los que están fuera de pantalla.

**Encargo.**
- Aplicar `content-visibility: auto` y `contain-intrinsic-size` al botón de cada miniatura.
- Usar una clase en `globals.css` para poder tener un tamaño intrínseco distinto en móvil (96px) y en escritorio (120px).
- Mantener el observer y el `loading="lazy"`.
- Medir con un PDF de 300+ páginas. Si no alcanza, proponer virtualización real como ítem aparte; no implementarla acá.

**Archivos.** `frontend/src/components/ui/pdf/pdf-thumbnail.tsx`, `frontend/src/app/globals.css`

**Aceptación.**
- La tira scrollea fluida con 300+ páginas.
- No hay saltos de layout al scrollear.
- La memoria del navegador baja o se mantiene estable.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S.

### PDF-06 · P2 · Ancho consistente en `pdftoppm`

**Problema.** `-scale-to <width>` ajusta el lado mayor a `width`. Para una página vertical de 612×792 pt con `width=320` el JPEG sale 248×320, no 320 de ancho como en imágenes y videos. Verificado con poppler 26.11: `-scale-to 320` -> 248×320; `-scale-to-x 320 -scale-to-y -1` -> 320×415.

**Encargo.**
- Cambiar la rama PDF a `-scale-to-x <width> -scale-to-y -1`.
- Mantener `-jpeg -singlefile -f <page> -l <page>`.
- Verificar con un PDF vertical y uno horizontal que el ancho sea el configurado.
- Documentar en `README.md` que el ancho del thumbnail PDF ahora es consistente con imágenes y videos.
- No implementar no-upscaling en este ítem: requiere `pdfinfo` para calcular el DPI y queda como decisión abierta.

**Archivos.** `backend/src/modules/files/thumbnail.rs`, `README.md`

**Aceptación.**
- PDF vertical: ancho del JPEG ≈ `POCKET_THUMB_WIDTH`.
- PDF horizontal: ancho del JPEG ≈ `POCKET_THUMB_WIDTH`.
- `./scripts/check.sh` pasa.

**Esfuerzo.** S.

### PDF-07 · P2 · Errores y reintento

**Problema.** Un PDF corrupto muestra un mensaje sin acción. Una página que falla al renderizar deja un hueco sin feedback. Una miniatura que falla queda vacía.

**Encargo.**
- `Document`: capturar `onLoadError`, mostrar mensaje y botón "Reintentar" que incremente un `reloadToken` y remonte el documento con `key`.
- `<Page>` principal: `onRenderError` -> overlay con mensaje y botón de reintento de la página.
- Miniatura `<img>`: `onError` -> ícono; limpiar el fallo cuando cambie `version`.
- Resetear el error al cambiar de página o de archivo.

**Archivos.** `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `frontend/src/components/ui/pdf/pdf-thumbnail.tsx`, `frontend/src/config/texts.ts`

**Aceptación.**
- Un PDF corrupto muestra error y el botón reintenta la carga.
- Una página con error muestra feedback y se puede reintentar.
- Una miniatura fallida muestra el ícono sin romper la tira.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S-M.

### PDF-08 · P2 · Ir a página y accesibilidad

**Problema.** En un PDF de 200 páginas solo se puede navegar con prev/next o con la tira. El indicador de página no se anuncia a lectores de pantalla.

**Encargo.**
- Agregar al toolbar un input numérico para ir a página, con Enter y blur.
- Clampear al rango `1..=pageCount`; si `pageCount` es 0, deshabilitado.
- Mantener prev/next y los atajos existentes.
- Agregar `aria-live="polite"` al indicador de página.
- Agregar los textos nuevos a `texts.ts`.

**Archivos.** `frontend/src/components/ui/pdf/pdf-toolbar.tsx`, `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `frontend/src/config/texts.ts`

**Aceptación.**
- Escribir 50 y presionar Enter navega a la página 50.
- Un valor fuera de rango se clampea.
- El indicador se anuncia al cambiar de página.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** S.

### PDF-09 · P3 · Capa de texto

**Problema.** `renderTextLayer={false}` impide seleccionar y copiar texto. También impide una futura búsqueda.

**Encargo.**
- Activar `renderTextLayer` solo en el `<Page>` principal; mantener `renderAnnotationLayer={false}`.
- Importar el CSS de la capa de texto de react-pdf.
- Verificar que no haya saltos de layout ni cambios de tamaño.
- Medir memoria antes/después en un PDF de texto denso.
- No activarlo en las miniaturas (ya son `<img>`).

**Archivos.** `frontend/src/components/ui/pdf/pdf-viewer.tsx`

**Aceptación.**
- El texto se puede seleccionar y copiar.
- El layout y el zoom se mantienen.
- La memoria no crece de forma desmedida.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** M.

### PDF-10 · P3 · cmaps y fuentes estándar self-hosted

**Problema.** react-pdf no configura `cMapUrl` ni `standardFontDataUrl`. Los PDFs con CMaps (CJK) o fuentes estándar no embebidas pueden fallar o depender de un CDN, algo incompatible con Termux/offline.

**Encargo.**
- Copiar `node_modules/pdfjs-dist/cmaps` y `node_modules/pdfjs-dist/standard_fonts` a `frontend/public/pdfjs/`.
- Automatizar la copia con un script de `postinstall` o con un script documentado que se ejecute después de `npm ci`.
- Pasar `cMapUrl: "/pdfjs/cmaps/"`, `cMapPacked: true` y `standardFontDataUrl: "/pdfjs/standard_fonts/"` en las opciones memoizadas del `<Document>`.
- Documentar el tamaño y el motivo en `frontend/README` o en el `README.md` raíz.
- Probar con un PDF CJK.

**Archivos.** `frontend/package.json`, `frontend/scripts/`, `frontend/public/pdfjs/`, `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `README.md`

**Aceptación.**
- Un PDF CJK renderiza el texto.
- No hay requests a CDNs externos.
- `npm run build` compila y los assets se sirven desde `/pdfjs/`.
- `npx tsc --noEmit` y `npm run lint` limpios.

**Esfuerzo.** M.

### PDF-11 · P3 · Limpieza y hardening menor

**Problema.** Quedan detalles menores: el prefetch de `getPage(page ±1)` aporta poco y suma proxies al caché; `ratioCache` no se acota; hay tipos y estados que pueden quedar sin uso tras PDF-01.

**Encargo.**
- Revisar el prefetch de páginas adyacentes: medir y, si no hay mejora perceptible, eliminarlo.
- Acotar `ratioCache` si el número de páginas puede ser muy alto (por ejemplo, mantener solo las últimas 50 entradas).
- Eliminar imports, tipos y constantes que queden sin uso tras los cambios.
- Agregar `aria-busy` al contenedor mientras carga la página.
- No cambiar comportamiento visible.

**Archivos.** `frontend/src/components/ui/pdf/pdf-viewer.tsx`, `frontend/src/components/ui/pdf/pdf-constants.ts`

**Aceptación.**
- No quedan imports ni variables sin uso.
- `npx tsc --noEmit` y `npm run lint` limpios.
- La navegación y el zoom se comportan igual.

**Esfuerzo.** S.

## Ejecución por olas

### Ola 1 — Memoria

| Agente | Ítems | Archivos | Notas |
| --- | --- | --- | --- |
| Backend A | PDF-01 backend | `dto.rs`, `routes.rs`, `thumbnail.rs`, `docs/api/FILES/THUMBNAIL.yml` | Entrega el contrato `page`. |
| Frontend A | PDF-02 y PDF-01 frontend | `pdf-viewer.tsx`, `pdf-thumbnail.tsx`, `pdf-constants.ts`, `media-viewer.tsx`, `media-thumbnail.tsx`, `utils/media.ts` | Puede empezar por PDF-02; para PDF-01 frontend usa el contrato acordado y valida cuando Backend A esté listo. |

Backend A y Frontend A tocan archivos distintos y pueden correr en paralelo. El único acoplamiento es el contrato `page`, que ya está definido en este documento. Si preferís cero riesgo, esperá a Backend A antes de probar el frontend.

### Ola 2 — Red y caché

| Agente | Ítems | Archivos | Depende de |
| --- | --- | --- | --- |
| Backend B | PDF-04 backend | `download.rs`, `routes.rs`, `docs/api/FILES/DOWNLOAD FILE.yml` | Ola 1 |
| Frontend B | PDF-03 y PDF-05 | `pdf-viewer.tsx`, `pdf-thumbnail.tsx`, `globals.css` | PDF-01 |
| Frontend C | PDF-04 frontend | `media-viewer.tsx` | Ola 1 |

Los tres pueden correr en paralelo: Backend B toca backend, Frontend B toca los archivos de PDF y Frontend C toca `media-viewer.tsx`. Frontend B y C no comparten archivos entre sí.

### Ola 3 — Calidad y UX

| Agente | Ítems | Archivos | Depende de |
| --- | --- | --- | --- |
| Backend C | PDF-06 | `thumbnail.rs`, `README.md` | PDF-01 |
| Frontend D | PDF-07 y PDF-08 | `pdf-viewer.tsx`, `pdf-thumbnail.tsx`, `pdf-toolbar.tsx`, `texts.ts` | PDF-01 |

PDF-07 y PDF-08 comparten `pdf-viewer.tsx`, así que van en secuencia dentro del mismo agente. Backend C y Frontend D pueden correr en paralelo.

### Ola 4 — Opcionales

| Agente | Ítems | Archivos | Depende de |
| --- | --- | --- | --- |
| Frontend E | PDF-09, PDF-10 y PDF-11 | `pdf-viewer.tsx`, `pdf-constants.ts`, `utils/pdf.ts`, `package.json`, `public/pdfjs/` | Olas 1-3 |

Todo es frontend y comparte `pdf-viewer.tsx`; un solo agente en secuencia. Ejecutar solo si el humano lo pide.

### Grafo de dependencias

```text
PDF-01 ──> PDF-05
   │
   ├──> PDF-06
   │
   └──> PDF-07

PDF-01, PDF-02 ──> PDF-09

PDF-03 ──> PDF-10

PDF-01, PDF-02, PDF-03 ──> PDF-11

PDF-02, PDF-04, PDF-08  (independientes)
```

## Verificación

### Backend

```bash
cd backend
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test
```

Casos con `curl`:

```bash
# página 1 (default) y página 3
curl -sD - -o /tmp/p1.jpg 'http://127.0.0.1:8080/api/files/thumbnail/pdf?path=<pdf>'
curl -sD - -o /tmp/p3.jpg 'http://127.0.0.1:8080/api/files/thumbnail/pdf?path=<pdf>&page=3'

# página inválida
curl -sD - -o /dev/null 'http://127.0.0.1:8080/api/files/thumbnail/pdf?path=<pdf>&page=0'

# contenido: ETag, 304 y Range
curl -sD - -o /dev/null 'http://127.0.0.1:8080/api/files/content?path=<pdf>'
curl -sD - -o /dev/null -H 'If-None-Match: "<etag>"' 'http://127.0.0.1:8080/api/files/content?path=<pdf>'
curl -sD - -o /dev/null -H 'Range: bytes=0-99' 'http://127.0.0.1:8080/api/files/content?path=<pdf>'
```

Resultados esperados:
- PDF: 200 `image/jpeg`; `page=3` devuelve una imagen distinta de `page=1`.
- `page=0`: 400 sin crear archivos de caché.
- Contenido: 200 con `ETag` y `Cache-Control`; segundo request 304; `Range` 206.
- Editar el PDF cambia el `ETag` y fuerza regeneración del thumbnail.

### Frontend

```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

Casos:
- PDF de 200+ páginas: recorrer la tira no dispara renders de pdf.js para miniaturas; la memoria se mantiene estable.
- DevTools → Network: las miniaturas son requests JPEG al backend; con `disableAutoFetch` no se descarga el archivo completo.
- Emular DPR 3 y zoom 250 %: la página se ve y el canvas no supera el tope.
- PDF corrupto: error y reintento.
- PDF CJK (solo PDF-10): renderiza sin requests externos.

### Medición de impacto

- Navegador: DevTools → Memory → comparar heap antes/después de PDF-01 con un PDF de 200+ páginas.
- Red: DevTools → Network → tamaño transferido al abrir y reabrir el mismo PDF.
- Backend: `du -sh ~/.cache/mini-control-termux/thumbnails` antes/después de recorrer un PDF largo.
- Android/Termux: `adb shell dumpsys meminfo <package>` si está disponible.

## Decisiones abiertas

| Decisión | Default propuesto | Cuándo revisar |
| --- | --- | --- |
| Miniaturas 100 % backend o fallback a pdf.js | Solo backend | Después de PDF-01 |
| `content-visibility` o virtualización real | `content-visibility` | PDF-05 |
| `Last-Modified` además de ETag | Solo ETag | PDF-04 |
| No-upscaling de PDFs chicos | Aceptar upscaling | PDF-06 |
| Capa de texto | Desactivada hasta P3 | PDF-09 |
| cmaps/fuentes self-hosted | Sí, si se usan PDFs CJK u offline | PDF-10 |
| Tope de páginas por thumbnail | 100 000 | PDF-01 |
| Versión de contenido | `<modified>-<size>` | PDF-04 |

## Tablero

| ID | Estado | Agente | Notas |
| --- | --- | --- | --- |
| PDF-01 | Hecho | Ola 1 | `page=N` en backend, `<img>` en la tira y versión compartida |
| PDF-02 | Hecho | Ola 1 | DPR y canvas acotados con `MAX_CANVAS_*` |
| PDF-03 | Hecho | Ola 2 | `disableAutoFetch` e `isEvalSupported: false` memoizados en `<Document>` |
| PDF-04 | Hecho | Ola 2 | ETag/304/If-Range en `/content` y `v=` en el frontend |
| PDF-05 | Hecho | Ola 2 | `content-visibility` con clase `.pdf-thumbnail` |
| PDF-06 | Hecho | Ola 3 | `-scale-to-x` con ancho exacto en PDF |
| PDF-07 | Hecho | Ola 3 | Reintento de documento y de página; miniatura con fallback |
| PDF-08 | Hecho | Ola 3 | Input de página, clamp y `aria-live` |
| PDF-09 | Hecho | Ola 4 | Capa de texto activa solo en la página principal |
| PDF-10 | Hecho | Ola 4 | cmaps y fuentes en `public/pdfjs/` con script de copia |
| PDF-11 | Hecho | Ola 4 | Prefetch eliminado, caché de ratios acotada y `aria-busy` |

## Historial

- 2026-12-11: plan inicial. Revisión del visor y de la tira de miniaturas: render en cliente con pdf.js, acumulación de páginas y canvas grande en HiDPI. Se definen PDF-01..PDF-11 y cuatro olas.
- 2026-12-12: Ola 1 aplicada (PDF-01 y PDF-02). El backend acepta `page`, la clave de caché separa páginas > 1 y la tira usa `<img>` contra el endpoint. Verificado con un PDF de 2 páginas: página 1 roja, página 2 azul, ETags distintos, `page=0` y `page=100001` -> 400, dos archivos de caché. `./scripts/check.sh` con 35 tests y `npm run build` en verde.
- 2026-12-12: Ola 2 aplicada (PDF-03, PDF-04 y PDF-05). `/api/files/content` envía `ETag` y `Cache-Control`, responde 304 ante `If-None-Match` y cae a 200 si `If-Range` no coincide; el visor memoiza `disableAutoFetch`/`isEvalSupported` y la tira usa `content-visibility` con tamaño intrínseco por breakpoint. E2E con `curl`: 200 con ETag, 304 débil/lista/`*`, 206 con `Content-Range`, `If-Range` viejo -> 200 completo, 416 sin rango, editar el archivo cambia el ETag. `./scripts/check.sh` con 37 tests y `npm run build` en verde.
- 2026-12-12: Ola 3 aplicada (PDF-06, PDF-07 y PDF-08). PDF vertical y horizontal generan thumbnails de 320 px de ancho con `-scale-to-x`; el visor permite reintentar documento y página, la miniatura cae al ícono y se recupera al cambiar la versión; el toolbar tiene input de página con Enter/blur, clamp y `aria-live`. Verificado por checks y build; falta prueba manual de UI en navegador.
- 2026-12-12: Ola 4 aplicada (PDF-09, PDF-10 y PDF-11). Capa de texto activa en la página principal, `cMapUrl`/`standardFontDataUrl` apuntan a `public/pdfjs/` (copiado por `postinstall`, ~2.5 MB), prefetch de páginas adyacentes eliminado, caché de ratios limitada a 50 entradas y `aria-busy` en el contenedor. En el build de producción, `/pdfjs/cmaps/UniGB-UCS2-H.bcmap` y `/pdfjs/standard_fonts/FoxitFixed.pfb` responden 200. Queda pendiente la prueba manual con un PDF CJK y la medición de memoria en navegador.

## Anexo A — Prompt maestro

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux

Leé AGENTS.md y docs/plan-pdf.md completos antes de empezar.

Objetivo: ejecutar el plan PDF por olas usando un subagente por cada fila de la tabla "Ejecución por olas". Tu tarea es orquestar, revisar diffs y validar; no hagas el trabajo de los ítems vos mismo.

Reglas:
- No hagas commits. No agregues comentarios en el código.
- Un solo agente por archivo a la vez. Si dos ítems comparten archivo, se ejecutan en secuencia dentro del mismo agente.
- No avances de ola hasta que ./scripts/check.sh pase y el diff esté revisado.
- Cada subagente debe leer su prompt del Anexo B y reportar archivos tocados, comandos y resultados.
- Al cerrar cada ítem, actualizá el Tablero de docs/plan-pdf.md (Pendiente -> Hecho) y agregá una línea al Historial.
- Si un ítem falla o requiere un cambio de contrato, detenete y reportá; no improvises fuera del plan.

Orden:
1. Ola 1: Backend A (PDF-01 backend) y Frontend A (PDF-02 + PDF-01 frontend).
2. Ola 2: Backend B (PDF-04 backend), Frontend B (PDF-03 + PDF-05) y Frontend C (PDF-04 frontend).
3. Ola 3: Backend C (PDF-06) y Frontend D (PDF-07 + PDF-08).
4. Ola 4 (opcional): Frontend E (PDF-09 + PDF-10 + PDF-11).

Al final: corré ./scripts/check.sh, resumí archivos tocados, resultados y pendientes.
```

## Anexo B — Prompts por agente

### Prompt 1 — Backend A (PDF-01 backend)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- backend/src/modules/files/dto.rs
- backend/src/modules/files/routes.rs
- backend/src/modules/files/thumbnail.rs
- docs/api/FILES/THUMBNAIL.yml
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-01), los archivos listados y docs/api/FILES/THUMBNAIL.yml.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo: que el endpoint PDF pueda generar el thumbnail de una página arbitraria, con caché por página, sin romper el contrato actual.

Requisitos:
- Agregar ThumbnailQuery { path: Option<String>, page: Option<u32> } en dto.rs. No modifiques PathQuery.
- Usar ThumbnailQuery en thumbnail_video, thumbnail_image y thumbnail_pdf.
- Pasar page a thumbnail::generate. Para Video e Image, ignorarlo.
- Validar page: default 1; 0 o > 100_000 -> AppError::BadRequest.
- cache_key: pasarle un Option<u32> ya normalizado (Some(page) solo para Pdf con page > 1, None para el resto). La página 1 debe seguir usando la misma clave que el thumbnail del listado.
- run: en la rama Pdf usar -f {page} -l {page}. Mantener -jpeg -singlefile y el ancho actual.
- Actualizar las firmas y los tests que llaman a generate/cache_key.
- Agregar tests: page=0 -> 400; cache_key de página 1 distinto de página 2; page=1 no altera la clave existente.
- Actualizar docs/api/FILES/THUMBNAIL.yml con el query page (opcional, default 1, solo PDF) y 400 por page inválida.

Aceptación:
- cargo check --all-targets limpio.
- cargo clippy --all-targets -- -D warnings limpio.
- cargo test pasa.
- Reportar: archivos tocados, comandos y resultados, y cómo verificaste que dos páginas generan JPEGs distintos.
```

### Prompt 2 — Frontend A (PDF-02 + PDF-01 frontend)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/media/media-viewer.tsx
- frontend/src/components/ui/media/media-thumbnail.tsx
- frontend/src/components/ui/pdf/pdf-viewer.tsx
- frontend/src/components/ui/pdf/pdf-thumbnail.tsx
- frontend/src/components/ui/pdf/pdf-constants.ts
- frontend/src/utils/media.ts
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-01 y PDF-02) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Parte 1 (PDF-02): tope de devicePixelRatio y canvas
- Calcular un devicePixelRatio efectivo para el <Page> principal.
- Tope: min(window.devicePixelRatio, 2), 4096 px por lado y 16 Mpx de área, usando pageWidth * zoom y pageRatio (fallback 1.4).
- Agregar las constantes a pdf-constants.ts.
- Pasar el valor por la prop devicePixelRatio del <Page>.
- No cambiar el zoom visible ni el auto-fit.

Parte 2 (PDF-01 frontend): miniaturas como <img>
- Extraer el cálculo de versión <modified>-<size> a utils/media.ts y reutilizarlo en media-thumbnail.tsx y media-viewer.tsx.
- media-viewer.tsx: pasar filePath={entry.path} y version a PdfViewer.
- pdf-viewer.tsx: recibir filePath y version; pasarlos a PdfThumbnailList.
- pdf-thumbnail.tsx: reemplazar <Page> por <img loading="lazy"> con src=/api/files/thumbnail/pdf?path=...&page=N&v=...
- Mantener el IntersectionObserver compartido; no pedir páginas fuera de pantalla.
- onError: mostrar el ícono y reintentar cuando cambie la versión.
- Eliminar el import de Page, THUMBNAIL_WIDTH y canvasBackground del thumbnail.
- No cambiar el resto de la UI.

Aceptación:
- npx tsc --noEmit limpio.
- npm run lint limpio.
- La tira no importa Page ni dispara renders de pdf.js.
- Con DPR 3 y zoom 250 % la página se ve y el canvas respeta los topes.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 3 — Backend B (PDF-04 backend)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- backend/src/modules/files/download.rs
- backend/src/modules/files/routes.rs
- docs/api/FILES/DOWNLOAD FILE.yml
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-04), download.rs, routes.rs y thumbnail.rs (para reutilizar el comparador de If-None-Match).
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo: que /api/files/content se pueda cachear y revalidar.

Requisitos:
- Agregar etag: String a DownloadOutcome. Calcularlo con SHA-256 de path canónico + mtime en nanosegundos + tamaño.
- En download_file, enviar ETag y Cache-Control: private, max-age=86400.
- Si If-None-Match coincide y no hay Range, responder 304 con ETag y Cache-Control.
- Mantener Range -> 206 y Accept-Ranges: bytes.
- Si hay Range e If-Range no coincide, responder 200 completo.
- Extraer o duplicar el comparador de If-None-Match de thumbnail.rs. No cambies el comportamiento de los thumbnails.
- Actualizar docs/api/FILES/DOWNLOAD FILE.yml con ETag, Cache-Control, 304 y If-None-Match.

Aceptación:
- cargo check --all-targets limpio.
- cargo clippy --all-targets -- -D warnings limpio.
- cargo test pasa.
- curl: 200 con ETag; If-None-Match -> 304; Range -> 206; editar el archivo cambia el ETag.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 4 — Frontend B (PDF-03 + PDF-05)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/pdf/pdf-viewer.tsx
- frontend/src/components/ui/pdf/pdf-thumbnail.tsx
- frontend/src/app/globals.css
Requisito: PDF-01 ya aplicado (la tira usa <img>, no <Page>).
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-03 y PDF-05) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) PDF-03 opciones del documento
- Crear un objeto de opciones memoizado con disableAutoFetch: true e isEvalSupported: false.
- Pasarlo a <Document options={...}>.
- No cambiar el worker ni el resto de la configuración.

2) PDF-05 content-visibility
- Aplicar content-visibility: auto y contain-intrinsic-size al botón de cada miniatura.
- Usar una clase en globals.css: 96px en móvil y 120px en escritorio (md).
- Mantener el observer y loading="lazy".
- No implementar virtualización real.

Aceptación:
- npx tsc --noEmit limpio.
- npm run lint limpio.
- Con DevTools → Network, un PDF grande no se descarga completo.
- La tira scrollea fluida con 300+ páginas y sin saltos de layout.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 5 — Frontend C (PDF-04 frontend)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/media/media-viewer.tsx
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-04) y media-viewer.tsx.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo: que la URL de /api/files/content cambie cuando cambia el archivo.

Requisitos:
- Añadir v=<modified>-<size> a contentUrl en media-viewer.tsx.
- Usar el mismo criterio que media-thumbnail.tsx (modified null -> sin v).
- Mantener el mismo contentUrl para visor PDF, imagen, audio y video.
- No cambiar la UI ni el resto de la lógica.

Aceptación:
- npx tsc --noEmit limpio.
- npm run lint limpio.
- Editar un archivo cambia la URL de contenido; reabrirlo no muestra la versión vieja.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 6 — Backend C (PDF-06)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- backend/src/modules/files/thumbnail.rs
- README.md
Requisito: PDF-01 ya aplicado (page en la rama PDF).
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-06), thumbnail.rs y README.md.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

Objetivo: que el thumbnail PDF tenga el ancho configurado, no el lado mayor.

Requisitos:
- En la rama PDF de run, cambiar -scale-to <width> por -scale-to-x <width> -scale-to-y -1.
- Mantener -jpeg -singlefile -f <page> -l <page>.
- Verificar con un PDF vertical y uno horizontal que el ancho sea el configurado.
- Documentar en README.md que el ancho del thumbnail PDF es consistente con imágenes y videos.
- No implementar no-upscaling (requiere pdfinfo); dejarlo documentado como decisión abierta.

Aceptación:
- PDF vertical: ancho ≈ POCKET_THUMB_WIDTH.
- PDF horizontal: ancho ≈ POCKET_THUMB_WIDTH.
- cargo test y cargo clippy --all-targets -- -D warnings limpios.
- Reportar: archivos tocados, comandos y resultados, y los tamaños obtenidos.
```

### Prompt 7 — Frontend D (PDF-07 + PDF-08)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/pdf/pdf-viewer.tsx
- frontend/src/components/ui/pdf/pdf-thumbnail.tsx
- frontend/src/components/ui/pdf/pdf-toolbar.tsx
- frontend/src/config/texts.ts
Requisito: PDF-01 ya aplicado (la tira usa <img>).
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-07 y PDF-08) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) PDF-07 errores y reintento
- Document: onLoadError -> mensaje + botón Reintentar que incrementa reloadToken y remonta con key.
- Page principal: onRenderError -> overlay con mensaje y reintento de la página.
- Miniatura <img>: onError -> ícono; limpiar el fallo al cambiar version.
- Resetear errores al cambiar de página o de archivo.

2) PDF-08 ir a página y accesibilidad
- Input numérico en el toolbar para ir a página, con Enter y blur.
- Clampear a 1..=pageCount; deshabilitado si pageCount es 0.
- Mantener prev/next y atajos existentes.
- aria-live="polite" en el indicador de página.
- Agregar textos a texts.ts.

Aceptación:
- Un PDF corrupto muestra error y el botón reintenta.
- Ir a la página 50 funciona; valores fuera de rango se clampean.
- npx tsc --noEmit y npm run lint limpios.
- Reportar: archivos tocados, comandos y resultados.
```

### Prompt 8 — Frontend E (PDF-09 + PDF-10 + PDF-11, opcional)

```text
Repo: /mnt/DiscoExterno/proyectos/personal/mini-control-termux
Trabajá solo en:
- frontend/src/components/ui/pdf/pdf-viewer.tsx
- frontend/src/components/ui/pdf/pdf-constants.ts
- frontend/src/utils/pdf.ts
- frontend/package.json
- frontend/scripts/ (si hace falta)
- frontend/public/pdfjs/ (assets copiados)
- README.md
Requisito: Olas 1-3 aplicadas.
Antes de tocar, leé AGENTS.md, docs/plan-pdf.md (PDF-09, PDF-10 y PDF-11) y los archivos listados.
No hagas commits. No agregues comentarios en el código. Respetá el estilo existente.

1) PDF-09 capa de texto
- Activar renderTextLayer solo en el <Page> principal; mantener renderAnnotationLayer={false}.
- Importar el CSS de la capa de texto de react-pdf.
- Verificar que no haya saltos de layout ni cambios de tamaño.

2) PDF-10 cmaps y fuentes
- Copiar node_modules/pdfjs-dist/cmaps y standard_fonts a frontend/public/pdfjs/.
- Automatizar la copia con un script de postinstall o un script documentado para después de npm ci.
- Pasar cMapUrl: "/pdfjs/cmaps/", cMapPacked: true y standardFontDataUrl: "/pdfjs/standard_fonts/" en las opciones del Document.
- Documentar el tamaño y el motivo.

3) PDF-11 limpieza
- Revisar el prefetch getPage(page ±1): medir y eliminarlo si no aporta.
- Acotar ratioCache a las últimas 50 entradas.
- Eliminar imports, tipos y constantes sin uso.
- Agregar aria-busy al contenedor mientras carga la página.

Aceptación:
- Texto seleccionable y copiable sin romper el layout.
- PDF CJK renderiza sin requests externos.
- npm run build compila y los assets se sirven desde /pdfjs/.
- npx tsc --noEmit y npm run lint limpios.
- Reportar: archivos tocados, comandos y resultados.
```