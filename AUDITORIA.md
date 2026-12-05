# Auditoría y plan de release — CodeAgenda 2.0

**Fecha:** 2026-12-05
**Alcance:** versión web publicada en GitHub Pages (`/AGENDA/`) y preparación del
futuro APK.
**Método:** revisión manual del código original, análisis estático, ejecución de
la app real en un DOM harness, pruebas del service worker y del generador ZIP.

---

## 1. Resumen ejecutivo

La versión anterior tenía un problema crítico de **XSS almacenado** y, al mismo
tiempo, un **fallo de carga de DOMPurify** que dejaba la app en blanco después
del primer guardado. La sanitización externa no solo era evitable: también
rompía el formato del código porque interpretaba etiquetas como `<b>` o `<pre>`.

La versión 2.0 elimina la interpretación de HTML por completo:

- todo el contenido del usuario se inserta con `textContent`;
- no hay `innerHTML`, `eval`, `document.write` ni scripts de terceros;
- la CSP es estricta y no usa nonces estáticos ni `'unsafe-inline'`;
- el almacenamiento se valida, migra y protege contra JSON corrupto y cuota
  llena;
- los backups pueden cifrarse con AES-256-GCM + PBKDF2-SHA256;
- el service worker ya no falla entero si falta un asset y no sirve versiones
  viejas en modo cache-first.

Resultado de las pruebas: **18/18 integración, 3/3 almacenamiento, 5/5 service
worker, ZIP válido verificado con `unzip -t`**.

---

## 2. Hallazgos y estado

Severidad orientativa: **Crítica** = ejecución de código o pérdida total de
datos; **Alta** = app inutilizable o datos corruptos; **Media** = fuga/errores
explotables en contextos concretos; **Baja** = robustez, accesibilidad o UX.

| ID | Sev. | Hallazgo | Impacto | Estado |
|----|------|----------|---------|--------|
| CA-01 | Crítica | XSS almacenado: `card.innerHTML` con título/código del usuario y sanitizador externo evitable | Ejecución de JS en el origen de la app; robo de backups y datos locales | **Corregido** |
| CA-02 | Alta | SRI roto en DOMPurify (`sha384-8J2X3... (hash real)`) | El CDN se bloquea, `DOMPurify` no existe, `renderBlocks()` lanza `ReferenceError` y la app queda en blanco tras guardar | **Corregido** (sin dependencia externa) |
| CA-03 | Alta | CSP con nonce fijo `codeagenda`, CDN permitido y `style-src 'unsafe-inline'` | La defensa en profundidad era decorativa; un XSS podía reutilizar el nonce | **Corregido** |
| CA-04 | Alta | `JSON.parse` y `localStorage.setItem` sin `try/catch` | Un dato corrupto o la cuota llena rompen la app y pueden perder cambios | **Corregido** |
| CA-05 | Alta | Edición/borrado por índice de array | Tras borrar o reordenar, se edita/borra el bloque equivocado | **Corregido** (IDs estables) |
| CA-06 | Alta | SW `cache.addAll(ASSETS)` | Si un solo asset falla (404/red), no se instala ningún cache y se pierde el offline | **Corregido** (`allSettled` por asset) |
| CA-07 | Media | SW cache-first para assets y navegación | El usuario queda en una versión vieja aunque publique una nueva | **Corregido** (network-first + SWR) |
| CA-08 | Alta | Manifest con rutas absolutas `/share-target/` y `/open-file/` | En GitHub Pages (`/AGENDA/`) apuntan a la raíz del dominio: share y apertura de archivos no funcionan | **Corregido** (rutas relativas) |
| CA-09 | Media | Share Target y file handlers “de adorno” | El SW no guardaba el payload y la app no lo consumía | **Corregido** (Cache API + `launchQueue`) |
| CA-10 | Media | Nombre de descarga sin sanear y `revokeObjectURL` inmediato | Nombres raros, colisiones y descargas fallidas en algunos navegadores | **Corregido** |
| CA-11 | Media | `alert()`/`confirm()` para todo | Bloquea la UI, no es accesible ni testeable, rompe el foco | **Corregido** (diálogos nativos + toasts) |
| CA-12 | Media | `user-scalable=no`, sin `lang`, sin labels ni foco visible | Zoom bloqueado y navegación por teclado/lector de pantalla pobre | **Corregido** |
| CA-13 | Media | `code.trim()` al guardar | Se comían espacios/saltos significativos del código | **Corregido** |
| CA-14 | Media | Sin límites de tamaño ni de cantidad | Un pegado enorme congela el render o llena el storage sin aviso | **Corregido** (400 KB/bloque, 2.000 bloques, preview acotado) |
| CA-15 | Baja | `AudioContext` creado/reproducido sin gesto | Advertencias de autoplay y audio bloqueado | **Corregido** (desbloqueo en el primer gesto) |
| CA-16 | Baja | `security-headers.json` “de mentira” en GitHub Pages | Da falsa sensación de seguridad: Pages no aplica cabeceras HTTP personalizadas | **Documentado** (CSP real en `<meta>`; archivo para servidor propio) |
| CA-17 | Baja | Clave legacy `codeagenda_blocks` sin migración | Al cambiar el esquema se “perdían” los bloques viejos | **Corregido** (migración + validación) |

---

## 3. Detalle de las correcciones

### 3.1 XSS y renderizado (CA-01, CA-02, CA-03)

**Antes**

```js
const safeTitle = sanitizeHTML(block.title);
card.innerHTML = `<div>${safeTitle}</div><pre>${safeCode}</pre>`;
```

- DOMPurify venía de `cdn.jsdelivr.net` con un `integrity` inválido.
- Si el CDN o el SRI fallaban, `DOMPurify.sanitize` lanzaba y no se renderizaba
  nada.
- Aunque cargara, permitía `<b>`, `<pre>`, etc., así que el código mostrado no
  era el código real (las etiquetas se interpretaban) y la superficie de ataque
  seguía existiendo.

**Ahora**

- `app.js` no usa `innerHTML` ni `insertAdjacentHTML`.
- Los títulos, tags, metadatos y código se asignan con `textContent`.
- El resaltado de sintaxis construye `span` con clases fijas y nodos de texto.
- No hay dependencias externas ni fuentes remotas: la app es 100 % local.
- CSP:

```text
default-src 'self'; script-src 'self'; style-src 'self';
img-src 'self' data: blob:; font-src 'self'; connect-src 'self';
manifest-src 'self'; worker-src 'self'; media-src 'none';
object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none';
```

Verificación: prueba de integración con `<img onerror>`, `<script>` y `<b>` en
título y código; el DOM resultante no contiene nodos `img`, `script` ni `b`, y
el texto se muestra literal.

### 3.2 Almacenamiento y datos (CA-04, CA-05, CA-14, CA-17)

- Clave nueva `codeagenda.v2`; migración automática desde `codeagenda_blocks`.
- `normalizeBlock()` valida tipos, extensión, tags, fechas, ID y tamaño.
- IDs estables (`crypto.randomUUID()` con fallback) en lugar de índices.
- Si el JSON está corrupto:
  - no se borra: se guarda una copia cruda en `codeagenda.corrupt.<timestamp>`;
  - se avisa con un toast;
  - la app arranca en estado vacío en vez de romperse.
- Si `setItem` falla por cuota:
  - el bloque queda en memoria;
  - el estado muestra `sin guardar`;
  - se avisa que se exporte un backup.
- Límites: 400.000 caracteres por bloque, 2.000 bloques, 12 MB por archivo
  importado, preview de 4.000 caracteres / 70 líneas.
- El cache de conteo de líneas se invalida cuando cambia el código (bug detectado
  en QA: el contador quedaba viejo tras editar).

### 3.3 Backups (nuevo)

- JSON plano: `codeagenda-backup-AAAAMMDD-HHMM.json`.
- Cifrado: `.cagx` con este envelope:

```json
{
  "format": "codeagenda.cagx",
  "version": 1,
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 250000, "salt": "..." },
  "cipher": { "name": "AES-GCM", "iv": "..." },
  "data": "..."
}
```

- Sal e IV aleatorios por exportación (`crypto.getRandomValues`).
- AES-256-GCM aporta confidencialidad **y autenticación**: una contraseña
  incorrecta o un archivo alterado fallan al descifrar.
- La contraseña no se guarda en ningún lado. Mínimo 8 caracteres al exportar.
- Validación defensiva del envelope (iteraciones 100k–1M, longitudes de salt/IV,
  tamaño máximo de datos) antes de derivar la clave.
- Importación: detecta `.json` y `.cagx`, evita duplicados exactos y reasigna IDs
  si hay colisión.

### 3.4 Service worker (CA-06, CA-07, CA-08, CA-09)

- Cache versionada (`codeagenda-v2.0.0`) y limpieza de caches viejas al activar.
- Instalación tolerante: `Promise.allSettled` por asset; si falta un icono, el
  resto se cachea igual.
- Navegación: red primero, fallback a `index.html` cacheado, y una página 503
  mínima si nunca se abrió online.
- Assets: stale-while-revalidate (responde rápido y actualiza en segundo plano).
- Share Target real:
  - intercepta `POST /AGENDA/share-target`;
  - lee `title`, `text`, `url` y el archivo;
  - guarda el payload en la Cache API (`__shared__`);
  - redirige a `./?shared=1`;
  - la app lo consume, lo importa y limpia la URL.
- Apertura de archivos: `launchQueue` + `File` del sistema.
- Actualización controlada: la app muestra la barra y envía `SKIP_WAITING`; al
  cambiar el controlador se recarga una sola vez.

### 3.5 Descargas y ZIP (CA-10)

- `safeBase()` normaliza Unicode, reemplaza `\ / : * ? " < > |` y controles,
  colapsa espacios, recorta a 80 caracteres y evita nombres vacíos.
- `fileNameFor()` evita duplicar la extensión si el título ya la incluye.
- El ZIP se genera sin compresión (método *store*) con CRC32 propio:
  - `lib/zip.js` no tiene dependencias;
  - deduplica nombres de forma robusta (`a.js`, `a-2.js`, `a-2-2.js`);
  - neutraliza `../` (zip-slip);
  - marca UTF-8 para acentos y emojis.
- `URL.revokeObjectURL` se difiere 4 segundos para no cortar la descarga.

### 3.6 Accesibilidad y UX (CA-11, CA-12, CA-15)

- `<dialog>` nativo con `showModal()`: foco atrapado, `Esc` y backdrop.
- Confirmaciones y contraseñas con diálogos propios; toasts con acción
  “deshacer”.
- `aria-label`, `aria-pressed`, `aria-live`, `role`, `lang="es"`, foco visible.
- Viewport sin `user-scalable=no`; zoom permitido.
- `prefers-reduced-motion`: se salta el boot y se reducen animaciones.
- Sonido solo después de un gesto real (`pointerdown`/`keydown`).
- Atajos: `n`, `/`, `?`, `Ctrl/Cmd+K`, `Ctrl/Cmd+S`, `Ctrl/Cmd+Enter`, `Tab` en
  el editor.
- El nombre del archivo en la tarjeta es un botón accesible que abre el visor.

---

## 4. Pruebas ejecutadas

### 4.1 Sintaxis y assets

```text
node --check app.js            OK
node --check sw.js             OK
node --check lib/zip.js        OK
JSON.parse(manifest.json)      OK
JSON.parse(security-headers)   OK
GET /, /index.html, /styles.css, /app.js, /lib/zip.js,
    /manifest.json, /sw.js, /icon-192.png, /icon-512.png   → 200
```

### 4.2 Integración (18/18)

Se ejecutó el `app.js` real sobre `linkedom` con `localStorage`, `crypto`,
`Blob`, `caches` y descargas simuladas:

1. arranque vacío + estado vacío;
2. crear + persistir + render;
3. XSS neutralizado (`img`, `script`, `b` no se crean);
4. búsqueda por tag y limpieza;
5. fijar/desfijar;
6. editar sin duplicar;
7. copiar código exacto;
8. descarga individual;
9. ZIP con firmas y tamaños correctos;
10. cifrado AES-GCM + PBKDF2 round-trip real con WebCrypto;
11. borrar + deshacer;
12. tema persistido;
13. visor accesible desde el nombre;
14. contador de líneas actualizado tras editar;
15. nombre de descarga saneado (`../../evil` → `evil.js`);
16. preview acotado + visor con código completo;
17. consola (`stats`, `theme`, `help`, comando inválido);
18. importar un JSON válido que no es backup como bloque de código.

### 4.3 Almacenamiento (3/3)

- **legacy:** migra `codeagenda_blocks` a `codeagenda.v2` sin perder bloques ni
  extensiones.
- **corrupt:** JSON inválido no rompe la app, conserva copia cruda y avisa.
- **quota:** escritura bloqueada → el bloque queda en memoria, el estado dice
  `sin guardar` y se avisa; no finge que guardó.

### 4.4 Service worker (5/5)

- instala cacheando los 8 assets;
- activa, borra la cache vieja y conserva `codeagenda-shared`;
- share target guarda el payload y redirige a `?shared=1`;
- navegación offline cae al `index.html` cacheado;
- `SKIP_WAITING` activa la versión nueva.

### 4.5 ZIP

```text
unzip -t codeagenda.zip  →  No errors detected
```

También se verificaron nombres UTF-8 (`ñandú-🚀.py`) con `python3 zipfile`;
`unzip` los muestra mal solo por el locale POSIX del entorno de prueba.

### 4.6 Límite de esta auditoría

No se pudo ejecutar Chromium en este entorno (el binario disponible depende de
un snap no instalado y la descarga del headless shell excedió el tiempo). Por
eso la verificación funcional se hizo con un DOM harness que ejecuta el
`app.js` real, más revisión estática de CSS/HTML. **Antes de publicar conviene
una pasada manual en Android/Chrome y Safari/iOS**, sobre todo para:
descargas, `<dialog>`, teclado virtual, share target y modo standalone.

---

## 5. Riesgos residuales

1. **localStorage no cifra en reposo.** Quien tenga acceso al perfil del
   navegador/dispositivo puede leer los bloques. El cifrado actual protege los
   *backups*, no el almacenamiento vivo. En el APK se puede migrar a
   SQLCipher/Keystore en una fase posterior.
2. **Mismo origen.** Cualquier otro JS que se ejecute en `papiromesa-ux.github.io`
   podría leer el storage. La CSP y la ausencia de dependencias reducen mucho la
   superficie, pero GitHub Pages comparte origen por cuenta. Para máxima
   separación, usar un dominio propio o el APK.
3. **Sin protección ante un dispositivo comprometido.** No hay autenticación
   local; el modelo es “dispositivo de confianza”.
4. **Share target depende del navegador.** Chrome/Android lo soporta; iOS y
   algunos navegadores no. La app sigue funcionando con importación manual.
5. **Cuota de localStorage.** Aunque se avisa, no hay compresión ni IndexedDB.
   Si la agenda crece mucho, el siguiente paso es IndexedDB.
6. **Cabeceras HTTP.** En GitHub Pages no se aplican; `security-headers.json` es
   una guía para Netlify/Cloudflare/nginx. La protección efectiva en Pages es el
   `<meta>` CSP + no usar HTML de usuario.
7. **Service worker y versiones.** Al publicar cambios hay que incrementar
   `VERSION` en `sw.js` para forzar la limpieza de cache. Si no, los assets se
   revalidan igual, pero la cache vieja puede quedar hasta la próxima activación.

---

## 6. Roadmap del APK

El objetivo es un APK **nativo instalable**, no una PWA ni un acceso directo.
Recomendación: **Capacitor** (WebView empaquetado con los assets dentro del APK).
Ventajas: reutiliza el 100 % de la app, funciona sin red, permite plugins nativos
para guardar archivos/compartir y no depende de GitHub Pages.

### Fase 0 — Decisiones

- `appId`: `com.papiromesa.codeagenda`
- `appName`: `CodeAgenda`
- `versionName`: `2.0.0`; `versionCode`: `20000`
- `minSdk`: 23+; `targetSdk`: el exigido por Play en el momento del release.
- Permisos deseados: **ninguno** para el MVP (sin INTERNET, sin storage, sin
  cámara/micrófono/ubicación).
- Distribución: APK directo y, si se quiere, Play Store/F-Droid.

### Fase 1 — Empaquetado base (1–2 días)

```bash
mkdir codeagenda-app && cd codeagenda-app
npm init -y
npm i @capacitor/core @capacitor/android
npm i -D @capacitor/cli
npx cap init CodeAgenda com.papiromesa.codeagenda --web-dir=www

mkdir -p www/lib
cp ../AGENDA/index.html ../AGENDA/styles.css ../AGENDA/app.js \
   ../AGENDA/manifest.json ../AGENDA/icon-192.png ../AGENDA/icon-512.png www/
cp ../AGENDA/lib/zip.js www/lib/
npx cap add android
npx cap sync
```

Ajustes:

- `capacitor.config.json`: `android.allowMixedContent: false`,
  `server.androidScheme: "https"`.
- **No** copiar `sw.js` al APK, o saltar `initSW()` cuando
  `window.Capacitor?.isNativePlatform()` sea verdadero.
- Verificar que WebCrypto funcione en `https://localhost` (debería).
- Probar que el WebView no necesite permiso `INTERNET`; si Capacitor lo agrega
  por defecto, evaluar quitarlo y verificar que los assets locales sigan
  cargando.

### Fase 2 — Archivos y backups (2–4 días)

En WebView, `a.download` y los blobs no son confiables. Hay que abstraer las
salidas:

- `saveFile(name, blob)`:
  - web: `<a download>` (lo actual);
  - APK: `@capacitor/filesystem` escribe en `Cache`/`Documents` y
    `@capacitor/share` abre el share sheet.
- `pickFiles()`:
  - web: `<input type="file">` (lo actual);
  - APK: `<input type="file">` del WebView o un plugin de file picker.
- ZIP y backups usan la misma abstracción.
- Import/export cifrado se mantiene igual (WebCrypto).
- Para “Guardar en Descargas” sin permisos, usar Storage Access Framework
  (plugin/SDK 29+) en lugar de pedir almacenamiento.

### Fase 3 — Integración con Android (2–3 días)

- Icono adaptativo (foreground/background) y splash con `@capacitor/assets`.
- Barra de estado acorde al tema (`@capacitor/status-bar`).
- Botón atrás: cerrar diálogos primero, luego salir (Capacitor ya maneja el
  historial del WebView; hay que enganchar `backButton`).
- **Compartir hacia CodeAgenda**: filtro `ACTION_SEND` + plugin que lea el texto/
  archivo y lo inyecte en la app.
- **Abrir archivos**: filtro `ACTION_VIEW` para `.txt`, `.md`, `.js`, `.json`,
  etc. y lectura vía `content://`.
- Esto reemplaza el Share Target/file handler web dentro del APK.

### Fase 4 — Seguridad y release (1–2 días)

- `android:usesCleartextTraffic="false"`.
- Desactivar depuración WebView en release.
- Revisar `android:exported` (solo launcher y filtros intencionales).
- Firma:
  ```bash
  keytool -genkeypair -v -keystore codeagenda-release.jks \
    -alias codeagenda -keyalg RSA -keysize 4096 -validity 10000
  ./gradlew assembleRelease
  apksigner verify --print-certs app-release.apk
  aapt dump badging app-release.apk
  ```
- Guardar el keystore y las contraseñas fuera del repo (GitHub Secrets).
- CI recomendado (GitHub Actions, más práctico que Termux):
  - `actions/setup-node`, `actions/setup-java@v4` (JDK 17),
    `android-actions/setup-android`;
  - `npm ci`, `npx cap sync android`, `./gradlew assembleRelease`;
  - subir el `.apk` como artifact.
- Termux es posible (JDK 17 + Gradle + cmdline-tools), pero el SDK de Android
  pesa varios GB y el build es más frágil; para el APK conviene CI o una PC.

### Fase 5 — Criterios de aceptación del APK

- [ ] Instala y abre sin red (modo avión).
- [ ] Crear/editar/borrar y **matar el proceso**: los datos siguen.
- [ ] Exportar JSON, importarlo en otro dispositivo y verificar bloques.
- [ ] Exportar `.cagx`, descifrarlo con la misma contraseña y con una incorrecta
      (debe fallar).
- [ ] Descargar un bloque y el ZIP; abrirlos desde el gestor de archivos.
- [ ] Compartir texto/archivo desde otra app y verlo en CodeAgenda.
- [ ] Abrir un `.js`/`.txt` desde el gestor y que se importe.
- [ ] Rotación, teclado, fuente grande, modo oscuro y `prefers-reduced-motion`.
- [ ] Sin permisos solicitados; sin tráfico de red.
- [ ] APK firmado, `versionCode` incrementado y `apksigner verify` OK.

### Fase 6 — Futuro (opcional)

- Almacenamiento nativo cifrado (SQLCipher o Keystore + AES) para el APK.
- IndexedDB para levantar el límite de localStorage.
- Exportación programada y verificación de integridad de backups.
- Sincronización **opt-in** cifrada de extremo a extremo (si algún día se pide;
  rompe el modelo “sin nube”, así que debe ser explícita y apagada por defecto).

---

## 7. Checklist antes de publicar la web

- [x] Sin `innerHTML`/`eval`/scripts inline.
- [x] CSP estricta en `<meta>`.
- [x] Rutas relativas para GitHub Pages.
- [x] Manifest válido con iconos 192/512.
- [x] Service worker versionado y tolerante a fallos.
- [x] Migración de datos viejos.
- [x] Backups plano y cifrado.
- [x] Pruebas de XSS, cuota, corrupción y ZIP.
- [ ] Pasada manual en Chrome Android y Safari iOS.
- [ ] Incrementar `VERSION` de `sw.js` en cada publicación.
- [ ] Confirmar que GitHub Pages sirve desde la rama/carpeta correcta.
