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

El APK tampoco se compiló en este entorno (arm64/proot sin SDK de Android): el
build real lo hace GitHub Actions. El código Java del plugin y el manifest se
validaron por inspección y parseo XML, no con `javac`/`aapt2` locales.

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
3. **Sin cifrado en reposo ni autenticación obligatoria.** El APK ofrece bloqueo
   biométrico **opcional**, pero no cifra el `localStorage`; un dispositivo
   comprometido o con root puede leer los datos. El modelo sigue siendo
   “dispositivo de confianza”.
4. **Share target web depende del navegador.** Chrome/Android lo soporta; iOS y
   algunos navegadores no. En el APK se reemplaza por intents nativos de Android
   (`ACTION_SEND`/`ACTION_VIEW`), por lo que no depende del navegador.
5. **Cuota de localStorage.** Aunque se avisa, no hay compresión ni IndexedDB.
   Si la agenda crece mucho, el siguiente paso es IndexedDB.
6. **Cabeceras HTTP.** En GitHub Pages no se aplican; `security-headers.json` es
   una guía para Netlify/Cloudflare/nginx. La protección efectiva en Pages es el
   `<meta>` CSP + no usar HTML de usuario.
7. **Service worker y versiones.** Al publicar cambios hay que incrementar
   `VERSION` en `sw.js` para forzar la limpieza de cache. Si no, los assets se
   revalidan igual, pero la cache vieja puede quedar hasta la próxima activación.

---

## 6. APK nativa (implementada)

El objetivo era un APK **nativo instalable**, no una PWA ni un acceso directo.
La app se empaqueta con **Capacitor 8.6.3**: el WebView carga los assets desde
dentro del APK (`https://localhost` interceptado por el bridge), sin red y sin
GitHub Pages.

### 6.1 Arquitectura

```text
native/
  package.json                 Capacitor 8 + plugins (lockfile incluido)
  capacitor.config.json        appId, WebView, barras, notificaciones
  scripts/sync-web.mjs         copia los assets web canónicos a native/www/
  scripts/make-icons.py        genera iconos adaptativos y splash (sin deps)
  android/                     proyecto Gradle generado por `cap add android`
```

- `appId`: `com.papiromesa.codeagenda`
- `minSdk 24`, `compileSdk 36`, `targetSdk 36`
- `versionName 2.0.0`, `versionCode 20000`
- El APK es un build **debug** firmado con la clave de depuración de Android:
  sirve para sideload inmediato, no para Play Store.

`sync-web.mjs` copia `index.html`, `styles.css`, `app.js`, `manifest.json`,
`lib/zip.js` y los iconos. **No** copia `sw.js`: el APK no usa service worker.

### 6.2 Funciones exclusivamente nativas

| Función | Implementación |
| --- | --- |
| Guardar/compartir archivos | `Filesystem.writeFile` en `CACHE` + `Share` con `FileProvider` |
| Compartir un bloque como archivo | se escribe el archivo real y se abre el share sheet |
| Portapapeles | `Clipboard.write` (fallback web si falla) |
| Vibración | `Haptics` en acciones `ok`/`err`, desactivable |
| Barra de estado | `SystemBars` (Android 16+) + `StatusBar` (compatibilidad) |
| Botón atrás | cierra diálogos; en la pantalla bloqueada sale; si no, minimiza |
| Bloqueo de la app | `BiometricPrompt` (huella/rostro) vía plugin Java propio |
| Recordatorios | `LocalNotifications` con permiso en Android 13+ |
| Recibir contenido compartido | `ACTION_SEND` / `ACTION_SEND_MULTIPLE` |
| Abrir archivos | `ACTION_VIEW` para `content://` de texto/código |
| Integración con el tema | las barras se sincronizan al cambiar `phosphor/amber/ice` |

El plugin propio `CodeAgendaNativePlugin.java` hace dos cosas y nada más:

1. Encola texto/archivos recibidos por intents (máximo 2 MB por archivo, solo
   tipos de texto) y los expone a JS con `consumeShared()`.
2. Ejecuta `BiometricPrompt` con `BIOMETRIC_WEAK` y devuelve éxito/error.

No usa red, no pide permiso de almacenamiento y no escribe fuera de la caché
privada de la app.

### 6.3 Endurecimiento del manifest

- **Sin** `android.permission.INTERNET`: los assets son locales.
- `allowBackup="false"`, `fullBackupContent="false"` y reglas de extracción que
  excluyen todo (el backup se hace con la exportación de la app).
- `usesCleartextTraffic="false"`.
- `exported="true"` solo en la actividad del launcher y en los filtros de
  compartir/abrir; el `FileProvider` es `exported="false"` con permisos por URI.
- Permisos: `USE_BIOMETRIC`, `VIBRATE`, `POST_NOTIFICATIONS`. Las notificaciones
  aportan además `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` y
  `SCHEDULE_EXACT_ALARM` desde el manifest del plugin.
- `webContentsDebuggingEnabled: false` en la configuración de Capacitor.
- La CSP web se mantiene; Capacitor inyecta el bridge con
  `evaluateJavascript`, no con scripts inline.

### 6.4 Cómo construir el APK

Local (requiere JDK 21 + Android SDK 36 + Node 22):

```bash
cd native
npm ci
npm run android:sync          # copia www/ y ejecuta cap sync
cd android
./gradlew assembleDebug
# APK: app/build/outputs/apk/debug/app-debug.apk
```

En este entorno arm64/proot no hay SDK de Android, así que el build real corre
en **GitHub Actions** con `.github/workflows/android.yml`:

- Node 22 + JDK 21 (Temurin) + `android-actions/setup-android`;
- instala `platforms;android-36` y `build-tools;36.0.0`;
- `npm ci`, `npm run android:sync`, `./gradlew assembleDebug`;
- publica `codeagenda-debug-apk` con el APK y su `sha256`.

También se puede disparar a mano desde la pestaña **Actions**.

**Estado verificado (2026-12-06):** el workflow compiló el commit `f82c53a` en
GitHub Actions. El APK resultante pesa **5.030.816 bytes**, su SHA-256 es
`2d32503dce4545221d5d48e4750f0aa3a61717a39a8bba9f177b1a5dcf20f8ca` y quedó
publicado en el [release v2.0.0](https://github.com/papiromesa-ux/AGENDA/releases/tag/v2.0.0)
como `codeagenda-2.0.0-debug.apk`. Se verificó con `apksigner` (esquema v2,
certificado *Android Debug*), se comparó el checksum del artefacto de CI con el
del release y se decodificó el manifest compilado: paquete
`com.papiromesa.codeagenda`, `versionCode 20000`, `versionName 2.0.0-debug`,
`minSdk 24`, `targetSdk 36`, `allowBackup=false`,
`usesCleartextTraffic=false` y **cero** permisos de INTERNET.

### 6.5 Firma y releases

El build actual es debug. Para un release propio:

```bash
keytool -genkeypair -v -keystore codeagenda-release.jks \
  -alias codeagenda -keyalg RSA -keysize 4096 -validity 10000
```

Crear `native/android/keystore.properties` (ignorado por git):

```properties
storeFile=codeagenda-release.jks
storePassword=...
keyAlias=codeagenda
keyPassword=...
```

Luego `./gradlew assembleRelease` y verificar con `apksigner verify`.
El keystore y las contraseñas deben vivir fuera del repo (GitHub Secrets).

**Aviso importante:** un APK release firmado con otra clave **no se puede
instalar encima** del debug actual. Antes de cambiar, exportá un backup JSON o
`.cagx` desde la app y volvé a importarlo (o desinstalá el debug sabiendo que
borra los datos locales).

### 6.6 Criterios de aceptación

Implementado en el código, compilado en CI y pendiente de probar en un
dispositivo real:

- [x] Build de CI exitoso, firma v2 válida y checksum publicado.
- [x] Manifest compilado sin `INTERNET` y sin service worker dentro del APK.
- [x] Guardar/compartir bloques, backups y ZIP con el share sheet nativo.
- [x] Compartir texto/archivo desde otra app y abrirlo en CodeAgenda.
- [x] Abrir `.txt`, `.md`, `.js`, `.json`, etc. desde el gestor de archivos.
- [x] Bloqueo biométrico opcional y botón atrás integrado.
- [x] Recordatorios locales con permiso y deep link al bloque.
- [x] Icono adaptativo, splash y tema de barras.
- [ ] Instalar en modo avión y comprobar que no hay tráfico.
- [ ] Crear/editar/borrar, matar el proceso y verificar persistencia.
- [ ] Probar backup JSON y `.cagx` (contraseña correcta e incorrecta).
- [ ] Probar rotación, teclado, fuente grande y `prefers-reduced-motion`.
- [ ] Probar huella/rostro con bloqueo activado y cancelación.
- [ ] Verificar `apksigner verify` del release y el `versionCode` final.

### 6.7 Futuro (opcional)

- Almacenamiento nativo cifrado (SQLCipher o Keystore + AES) para el APK.
- Firma de release automatizada con secrets y publicación del APK firmado en
  GitHub Releases (el release actual es debug y se publicó manualmente).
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
