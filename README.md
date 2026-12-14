# CodeAgenda

Bloques de código y terminal de descargas. Todo local, sin cuentas, sin nube y
sin telemetría. Estética de humo en blanco y negro, letra grande y cero ruido.

> Versión **2.1** web + APK con Capacitor. La auditoría, las pruebas y los
> detalles de build están en [`AUDITORIA.md`](AUDITORIA.md).

## Qué hay nuevo en 2.1

- **Terminal de descargas completa** al estilo Termux: `wget`, `curl` y
  `descargar` bajan archivos de internet; `files`, `cat`, `save`, `cp` y `rm`
  los administran. También tiene pegar, copiar salida, historial, autocompletado
  con `Tab` y `Ctrl+L`.
- **Bodega aparte en IndexedDB**: las descargas no tocan `localStorage`, así que
  un archivo pesado no borra ni corrompe tus bloques. Límite de 120 MB por
  archivo.
- **Modo ventana chiquita**: la app se achica a una ventana flotante centrada,
  útil para tenerla encima mientras hacés otra cosa. Se prende con el botón
  `ventana`, desde el menú o con la tecla `W`.
- **Solo blanco y negro**: temas `noche` y `día`, humo suave, sin scanlines, sin
  neón y sin sonidos. La vibración sigue siendo opcional.
- **Aviso de actualización en el APK**: consulta `version.json` y muestra un
  panel cuando hay un release nuevo. La 2.0.0 no lo tiene; hay que actualizar
  una vez a mano.
- Texto más grande, menos mayúsculas y menos adornos. La pantalla de arranque
  dura un segundo y medio.
- Colores nativos, splash y barras del sistema en gris/negro. El APK ahora pide
  `INTERNET`, porque la terminal no puede bajar nada sin ese permiso.

## Funciones

- Crear, editar, duplicar, fijar, borrar y deshacer bloques de código.
- Búsqueda por título, contenido o `#tag`; filtro por lenguaje y orden por
  fecha, nombre o tamaño.
- Resaltado propio para JS/TS, JSON, HTML, CSS, Python, shell, Markdown, SQL y
  más, sin librerías ni red.
- Visor completo con copiar/descargar y botón de pegar en el editor.
- Backup JSON, backup cifrado **AES-256-GCM + PBKDF2-SHA256** (WebCrypto) y
  exportación de todo a `.zip`.
- Importar por selector, arrastrar y soltar, Share Target y apertura de archivos
  (según soporte del navegador).
- PWA instalable, aviso de actualización y caché offline versionada.
- Accesibilidad: `<dialog>` nativo, foco visible, `aria-*`, atajos y
  `prefers-reduced-motion`.

## Terminal

Abrila con el botón `terminal`, `Ctrl`/`Cmd` + `K`, la tecla `?` o desde el
menú. Los archivos quedan en una bodega interna (`~/descargas`) y se pueden
guardar en el teléfono cuando quieras.

```text
wget <url> [nombre]     baja un archivo a ~/descargas
wget <url> --save       baja y abre el menú de guardar/compartir
traer <url> [nombre]    baja texto y lo crea como bloque
files                   lista lo bajado
cat <n>                 muestra texto o una vista previa
save <n>                guarda el archivo en el teléfono
cp <n>                  copia el contenido al portapapeles
rm <n>                  borra una descarga
df                      espacio libre y cuota
```

También funcionan `ls`, `find`, `open`, `new`, `import`, `export`, `zip`,
`theme [noche|día]`, `smoke [full|low|off]`, `window`, `stats`, `wipe`, `clear`,
`help` y `exit`. Los números (`<n>`) son los que muestra `files`.

**Ojo con el navegador:** por seguridad, una página web solo puede bajar de
servidores que permitan CORS. Si ves un error de red o de CORS, el servidor no
autoriza la descarga desde el navegador. El APK usa la pila nativa de Android
(CapacitorHttp) y no tiene esa limitación. Solo se aceptan enlaces `https://`.

## APK nativa

La carpeta [`native/`](native/) tiene el proyecto Android (Capacitor 8). El APK
agrega lo que la web no puede:

- guardar/compartir bloques, backups, ZIP y descargas con el share sheet;
- recibir texto/archivos por **compartir** y abrir archivos de código;
- descargas sin CORS mediante CapacitorHttp;
- bloqueo biométrico opcional y botón atrás integrado;
- recordatorios locales y vibración;
- barras del sistema sincronizadas con el tema.

**Descarga directa:**
[codeagenda-2.1.0.apk](https://github.com/papiromesa-ux/AGENDA/releases/download/v2.1.0/codeagenda-2.1.0.apk)
· [release v2.1.0](https://github.com/papiromesa-ux/AGENDA/releases/tag/v2.1.0)

El APK se genera con el workflow de GitHub Actions al empujar un tag `v*`, o
localmente con JDK 21, Node 22 y Android SDK 36:

```bash
cd native
npm ci
npm run android:sync
cd android && ./gradlew assembleDebug
# APK de prueba: app/build/outputs/apk/debug/app-debug.apk
```

Para un release firmado hace falta el keystore en los secretos
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` y
`ANDROID_KEY_PASSWORD`. Los detalles están en [`AUDITORIA.md`](AUDITORIA.md),
sección 5.

## Actualizaciones del APK

Desde la 2.1.0, la app consulta
[`version.json`](https://papiromesa-ux.github.io/AGENDA/version.json) al arrancar
y cada 6 horas. Si hay una versión más nueva, muestra un panel con las notas y
un botón para bajar el APK.

La **2.0.0 no trae ese chequeo**, así que las instalaciones viejas no se pueden
avisar solas: hay que instalar la 2.1.0 una vez a mano. Como la 2.0.0 se firmó
con una clave de depuración distinta, Android puede pedir desinstalarla antes.
Exportá un backup desde el menú de la 2.0.0, desinstalá e instalá la 2.1.0. De
ahí en adelante las actualizaciones usan la misma clave de release. Si habías
instalado el artifact `codeagenda-debug-apk` de Actions, también hay que
desinstalarlo una vez: ese APK de prueba usó la clave debug del runner.

## Desarrollo local

No hay build ni `npm install` para la web. Serví la carpeta con cualquier
servidor estático:

```bash
python3 -m http.server 8765
# abrir http://localhost:8765/
```

El service worker y WebCrypto necesitan `http://localhost` o HTTPS. Abrir
`index.html` con `file://` sirve para lo básico, pero sin SW, sin instalación y
con cifrado variable.

## Estructura

```text
index.html            interfaz y CSP
styles.css            sistema visual (temas, humo, ventana chiquita)
app.js                estado, bodega IndexedDB, terminal, UI y backups
lib/zip.js            generador ZIP sin dependencias (store + CRC32)
manifest.json         PWA, share target y file handlers
version.json          última versión disponible para el aviso del APK
sw.js                 service worker (precache, SWR, share target)
security-headers.json cabeceras recomendadas para un servidor real
native/               proyecto Capacitor + Android para el APK
.github/workflows/    build y release del APK en GitHub Actions
RELEASE_NOTES.md      notas que se publican con cada tag
AUDITORIA.md          auditoría, pruebas y build del APK
```

## Seguridad en una frase

El contenido del usuario **nunca** se interpreta como HTML: se arma con
`textContent` y atributos controlados. La CSP no permite scripts ni estilos
inline, y no se carga nada desde terceros.

## Pruebas

```bash
node --check app.js
node --check sw.js
node --check lib/zip.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"
```

Las pruebas de integración se corren con un arnés externo basado en jsdom que
ejecuta este `app.js` real (ver `AUDITORIA.md`, sección 4).

## Licencia

Ver [`LICENSE`](LICENSE).
