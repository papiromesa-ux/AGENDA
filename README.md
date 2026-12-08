# CodeAgenda

Agenda local de bloques de código con estética termux smooke.
Sin cuentas, sin nube, sin telemetría y sin dependencias externas: todo vive en el
`localStorage` del dispositivo y la app funciona offline.

> Versión web 2.0 + **APK nativa** con Capacitor. Instrucciones de build,
> firma y criterios de aceptación en [`AUDITORIA.md`](AUDITORIA.md).

## Funciones

- Crear, editar, duplicar, fijar, borrar y deshacer bloques de código.
- Búsqueda por título, contenido o `#tag`; filtro por lenguaje y orden por
  fecha, nombre o tamaño.
- Resaltado de sintaxis propio para JS/TS, JSON, HTML, CSS, Python, shell,
  Markdown, SQL y más, sin librerías ni red.
- Visor de código completo con copiar/descargar.
- Exportación/importación de backup JSON y backup cifrado
  **AES-256-GCM + PBKDF2-SHA256** (WebCrypto).
- Descarga de todos los bloques en un `.zip` generado en el navegador.
- Consola de comandos (`Ctrl`/`Cmd` + `K`): `new`, `ls`, `find`, `open`,
  `export`, `import`, `zip`, `theme`, `smoke`, `stats`, `wipe`, `help`.
- Temas `phosphor`, `amber` e `ice`; niveles de humo `full`, `low`, `off`.
- Importación por selector, arrastrar y soltar, Share Target y apertura de
  archivos (según soporte del navegador).
- Instalación como PWA, aviso de actualización y caché offline versionada.
- Accesibilidad: `<dialog>` nativo, foco visible, `aria-*`, atajos y
  `prefers-reduced-motion`.

## APK nativa

**Descarga directa (build debug verificada):**
[codeagenda-2.0.0-debug.apk](https://github.com/papiromesa-ux/AGENDA/releases/download/v2.0.0/codeagenda-2.0.0-debug.apk)
· SHA-256 `2d32503dce4545221d5d48e4750f0aa3a61717a39a8bba9f177b1a5dcf20f8ca`
· [release v2.0.0](https://github.com/papiromesa-ux/AGENDA/releases/tag/v2.0.0)

El APK pesa ~4,8 MB, requiere Android 7.0 (API 24) o superior y está firmado con
la clave **debug** de Android: sirve para instalar por sideload, no para Play
Store. En Android 14+ los recordatorios exactos pueden pedir el permiso especial
“Alarmas y recordatorios”; si no se concede, el sistema puede entregarlos con
retraso.

La carpeta [`native/`](native/) contiene el proyecto Android (Capacitor 8):

- guardar/compartir bloques, backups y ZIP con el share sheet de Android;
- recibir texto/archivos por **compartir** y abrir archivos de código;
- bloqueo biométrico opcional (huella/rostro) y botón atrás integrado;
- recordatorios locales y vibración;
- barras del sistema sincronizadas con el tema;
- **sin permiso de INTERNET**, sin service worker y sin telemetría.

Build local (JDK 21 + Node 22 + Android SDK 36):

```bash
cd native
npm ci
npm run android:sync
cd android && ./gradlew assembleDebug
```

El workflow [`.github/workflows/android.yml`](.github/workflows/android.yml)
compila el APK debug en GitHub Actions y lo publica como artifact
`codeagenda-debug-apk` (con `sha256`). La firma de release y el aviso sobre
cambiar de clave están en [`AUDITORIA.md`](AUDITORIA.md), sección 6.

## Desarrollo local

No hay build ni `npm install`. Serví la carpeta con cualquier servidor estático:

```bash
python3 -m http.server 8765
# abrir http://localhost:8765/
```

El service worker y WebCrypto requieren `http://localhost` o HTTPS. Abrir el
`index.html` con `file://` funciona para lo básico, pero sin SW, sin instalación
y con soporte de cifrado variable.

## Estructura

```text
index.html            interfaz y CSP
styles.css            sistema visual (temas, humo, scanlines, responsive)
app.js                estado, almacenamiento, UI, backup, consola
lib/zip.js            generador ZIP sin dependencias (store + CRC32)
manifest.json         PWA, share target y file handlers
sw.js                 service worker (precache, SWR, share target)
security-headers.json cabeceras recomendadas si migrás a un servidor real
native/               proyecto Capacitor + Android para el APK
.github/workflows/    build del APK debug en GitHub Actions
AUDITORIA.md          auditoría de seguridad, pruebas y build del APK
```

## Seguridad en una frase

El contenido del usuario **nunca** se interpreta como HTML: se construye con
`textContent` y atributos controlados. La CSP no permite scripts ni estilos
inline, y no se carga nada desde terceros.

## Pruebas

```bash
node --check app.js
node --check sw.js
node --check lib/zip.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"

# Los tests de integración se corrieron con un arnés externo basado en linkedom
# que ejecuta este app.js real (ver AUDITORIA.md, sección 4).
```

## Licencia

Ver [`LICENSE`](LICENSE).

## VIVA EL SEXO 🍑🍑🍑 ###
```
# ZALGERT-FOR-YOU
