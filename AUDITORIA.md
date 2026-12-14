# Auditoría y release — CodeAgenda 2.1

Documento de trabajo de la versión 2.1: qué cambió, qué se probó, qué riesgos
quedan y cómo se publica. La versión anterior era 2.0.

## 1. Resumen ejecutivo

La 2.1 convierte la consola de comandos en una **terminal de descargas** de
verdad y separa las descargas del almacenamiento de la agenda. Los bloques
siguen en `localStorage`; los archivos van a **IndexedDB**
(`codeagenda.files.v1`), de modo que llenar la bodega de descargas no borra ni
corrompe los bloques.

También se cambió la estética a **blanco y negro**, se agrandó la tipografía, se
quitó todo el sonido y se agregó un **modo ventana chiquita** para usar la app
como una ventana flotante. El APK ahora declara `android.permission.INTERNET`,
necesario para bajar archivos, y trae un **panel de actualización** que consulta
`version.json`.

La 2.0.0 instalada no tiene ese chequeo: no se puede avisar desde el servidor
porque el APK trae el código adentro. Ese primer salto a la 2.1.0 es manual.

## 2. Cambios de la 2.1

### 2.1 Terminal

- Comandos: `wget`, `curl`, `descargar`, `traer`, `files`, `cat`, `save`, `cp`,
  `rm`, `df`, además de los anteriores (`ls`, `find`, `open`, `new`, `import`,
  `export`, `zip`, `theme`, `smoke`, `window`, `update`, `stats`, `wipe`,
  `clear`, `exit`, `help`).
- Botones de pegar, copiar salida, ver archivos y limpiar.
- Historial con flechas, autocompletado con `Tab` y `Ctrl+L`.
- Descargas con progreso, corte a los 3 minutos y límite de **120 MB**.
- Solo enlaces `https://`; se rechazan `http://` y esquemas raros.
- `wget <url> --save` guarda directo con el share sheet (APK) o con la descarga
  del navegador (web).

### 2.2 Bodega de archivos

- IndexedDB, base `codeagenda.files.v1`, almacén `files`, índice por fecha.
- El registro guarda `id`, `name`, `type`, `size`, `at` y `blob`.
- Si IndexedDB no está disponible, hay un respaldo en memoria que dura lo que
  dura la pestaña. No se usa `localStorage` para archivos.
- “Borrar todo” limpia bloques y descargas, y lo avisa antes.
- El texto que se importa como bloque sigue limitado a **400 KB**; las descargas
  grandes se quedan como archivo, nunca como bloque.

### 2.3 Interfaz

- Temas `noche` y `día`. Los nombres viejos (`phosphor`, `amber`, `ice`, `dark`,
  `light`, `smoke`) se migran solos.
- Sin sonido: se eliminó el motor de audio. `beep()` solo hace vibración
  opcional.
- Menos texto, letra más grande, estadísticas en una línea, arranque de 1,25 s.
- Modo ventana chiquita: `body.window-mode`, ventana centrada de 460 px como
  máximo. Se activa con el botón, el menú o la tecla `W`.
- Se corrigió el cierre de los diálogos: antes el clic en el fondo nunca cerraba
  porque la condición estaba invertida.

### 2.4 Actualizaciones

- `version.json` publica la última versión, el APK y las notas.
- Al arrancar, el APK consulta `version.json` con un timeout de 15 s y guarda la
  respuesta 6 horas. Si hay una versión mayor, muestra el panel. Si Pages falla,
  prueba el mismo archivo en `raw.githubusercontent.com`.
- El aviso automático no se abre encima del editor, la terminal ni otro diálogo;
  se pospone para el próximo arranque o desbloqueo.
- El panel tiene “descargar apk”, “ver release”, “copiar enlace” y “después”.
- “Después” guarda el tag para no volver a mostrar el mismo aviso en cada
  arranque. La búsqueda manual desde el menú o `update` siempre lo muestra.
- El botón abre el navegador del sistema con un método nuevo del puente nativo
  (`CodeAgendaNative.openUrl`), no navega dentro del WebView.
- La comparación de versiones es numérica (`2.1.0` < `2.1.1` < `2.2.0`).

### 2.5 APK

- `versionCode 20100`, `versionName "2.1.0"`.
- `AndroidManifest.xml` declara `android.permission.INTERNET`.
- `capacitor.config.json` habilita `CapacitorHttp` para que las descargas
  nativas no choquen con CORS.
- Colores nativos, splash y barras en negro/blanco.
- Se mantiene `usesCleartextTraffic="false"`: la terminal solo acepta HTTPS.
- Los tags `v*` compilan una APK **release firmada** con un keystore estable y
  la publican como release. Los pushes a `main` solo generan el artifact debug.
- La 2.0.0 se firmó con una clave debug efímera; por eso Android puede pedir
  desinstalarla antes de instalar la 2.1.0. El artifact de prueba
  `codeagenda-debug-apk` de Actions también usa una clave debug del runner y
  hay que desinstalarlo una vez. Después de ese salto, las firmas son estables
  y el panel puede actualizar sin desinstalar.

## 3. Seguridad

- El contenido del usuario se renderiza con `textContent` y atributos
  controlados; nunca se interpreta como HTML.
- La CSP del `index.html` no permite scripts ni estilos inline y restringe
  `connect-src` a `'self'` y `https:` para que la terminal pueda descargar.
- No se carga nada desde terceros: no hay CDN, fuentes remotas ni analítica.
- Los backups cifrados usan AES-256-GCM con clave derivada por PBKDF2-SHA256.
- Las descargas se guardan como `Blob`; no se ejecutan ni se abren como HTML.
- El nombre del archivo se normaliza y se le quitan rutas antes de guardarlo.
- Riesgo aceptado: una URL maliciosa puede devolver contenido enorme o lento.
  Se mitiga con el límite de 120 MB y el timeout de 3 minutos.
- Riesgo aceptado: en la web las descargas dependen de CORS del servidor. No es
  un fallo de la app; el APK lo evita con CapacitorHttp.

## 4. Pruebas ejecutadas

### 4.1 Sintaxis y assets

```bash
node --check app.js
node --check sw.js
node --check lib/zip.js
node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"
node -e "JSON.parse(require('fs').readFileSync('security-headers.json'))"
```

Resultado: todo en verde.

### 4.2 Integración con jsdom

Se ejecutó `app.js` real dentro de jsdom con un `localStorage` y un
`indexedDB` simulados. Se verificó:

- arranque sin errores de referencia;
- crear, editar y borrar un bloque;
- cambio de tema y modo ventana;
- apertura de la terminal y comandos `help`, `stats`, `files`, `theme` y
  `window`;
- el panel de actualización con un `version.json` simulado y la comparación de
  versiones;
- que no queden referencias a sonido (`settings.sound`, `unlockAudio`).

Resultado: **OK**.

### 4.3 Terminal y bodega

- `wget` con URL inválida muestra el uso correcto.
- `wget` con `http://` se rechaza antes de tocar la red.
- `files` sin descargas responde claro.
- `rm` y `cat` sin argumentos no rompen la terminal.
- Con `fetch` simulado, `wget` guarda, `files` lista, `cat` muestra, `df`
  informa y `rm` borra.
- El respaldo en memoria de la bodega funciona si IndexedDB falla.

Resultado: **OK** en el arnés. Las descargas reales contra un servidor HTTPS
con CORS quedan en el checklist de publicación.

### 4.4 Service worker

- `CORE_ASSETS` incluye los archivos de la 2.1 y la versión de caché es
  `codeagenda-v2.1.0-r2`.
- Al activarse borra cachés viejas.
- La página offline usa fondo negro y letra blanca.

### 4.5 Límite de esta auditoría

No se compiló el APK en este entorno (no hay Android SDK). El workflow de
GitHub Actions es el encargado de generarlo. La firma y la instalación deben
verificarse en un teléfono antes de publicar el release.

## 5. APK: build y firma

Requisitos: JDK 21, Node 22, Android SDK 36.

```bash
cd native
npm ci
npm run android:sync
cd android && ./gradlew assembleDebug
# APK: app/build/outputs/apk/debug/app-debug.apk
```

Para release:

```bash
cd native/android
./gradlew assembleRelease
```

La firma usa `keystore.properties` si existe. **No** se versiona ese archivo ni
la clave. El workflow lee estos secretos del repositorio:

- `ANDROID_KEYSTORE_BASE64`: el `.p12` en base64.
- `ANDROID_KEYSTORE_PASSWORD`: contraseña del keystore.
- `ANDROID_KEY_PASSWORD`: contraseña de la clave (puede ser la misma).

El keystore es **PKCS12**, alias `codeagenda`. Una copia queda fuera del repo,
en `~/codeagenda-release/` del teléfono. Si se pierde, los releases futuros no
pueden actualizar encima de los instalados. Guardá esa carpeta.

Huella SHA-256 del certificado de firma:

```text
C6:04:C2:00:FC:A2:33:90:58:D4:C4:09:99:C3:71:DD:
47:53:06:55:06:5F:FD:48:0E:2F:B8:C8:AB:86:0B:38
```

Para comprobar que un APK salió con esta clave:

```bash
keytool -printcert -jarfile codeagenda-2.1.0.apk
```

Crear un tag dispara el build release y publica el APK:

```bash
git tag v2.1.0
git push origin v2.1.0
```

Antes de publicar:

- [ ] Confirmar `versionCode 20100` y `versionName 2.1.0`.
- [ ] Confirmar `INTERNET` en el manifest compilado.
- [ ] Probar `wget` de un archivo real en el APK.
- [ ] Probar guardar/compartir una descarga.
- [ ] Probar que “borrar todo” limpia bloques y descargas.
- [ ] Verificar el APK con `apksigner verify` y que la huella coincida.
- [ ] Instalar la 2.1.0 encima de una 2.1.0 anterior (misma firma).
- [ ] Probar el panel con una `version.json` de prueba más nueva.
- [ ] Actualizar `version.json` después del release.
- [ ] Avisar que la 2.0.0 necesita desinstalación manual una vez.

## 6. Riesgos residuales

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Cuota de IndexedDB llena | No se pueden guardar más descargas | Aviso de error, `rm` y `df`; los bloques no se tocan |
| CORS en la web | Algunas URLs no bajan | Usar el APK o un servidor con CORS |
| Archivos de 120 MB | Uso de memoria y disco | Límite duro y progreso visible |
| URL maliciosa | Contenido no confiable | No se ejecuta; se guarda como Blob y se normaliza el nombre |
| `version.json` caído o viejo | No aparece el aviso | Se cachea 6 h, hay búsqueda manual y el release sigue disponible |
| Firma distinta | Android no instala encima | Keystore estable en secretos; aviso de desinstalar una vez para la 2.0.0 |
| Service worker viejo | Queda una versión anterior cacheada | `VERSION` nueva y limpieza al activar |

## 7. Checklist de publicación web

- [ ] Subir `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.json`,
      `version.json` y `security-headers.json`.
- [ ] Confirmar que la CSP permite `connect-src https:`.
- [ ] Probar la terminal en HTTPS.
- [ ] Probar el modo ventana chiquita en un teléfono.
- [ ] Confirmar que no hay sonido en ninguna acción.
- [ ] Revisar que los bloques viejos migren de tema sin perderse.
- [ ] Publicar el tag `v2.1.0`, verificar el release y actualizar el enlace del
      README.
- [ ] Confirmar que `version.json` apunta al asset del release.
