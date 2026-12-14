# CodeAgenda 2.1.0

Terminal de descargas, almacenamiento aparte y estilo blanco y negro.

## Qué trae

- **Terminal de descargas**: `wget`, `curl`, `traer`, `files`, `cat`, `save`,
  `cp`, `rm` y `df`, con historial, pegar y copiar.
- **Bodega en IndexedDB**: las descargas no tocan `localStorage` ni borran tus
  bloques. Límite de 120 MB por archivo.
- **Modo ventana chiquita** para tener la app como ventana flotante.
- Temas `noche` y `día`, letra más grande y **sin sonido**.
- **Aviso de actualización** dentro del APK: revisa `version.json` y muestra un
  panel cuando hay una versión nueva.
- Permiso de `INTERNET` para que la terminal pueda descargar.
- Corrección del atajo `?action=terminal` y del cierre de diálogos.

## Instalación

1. Bajá `codeagenda-2.1.0.apk`.
2. Permití instalar apps de origen desconocido para el navegador o el gestor de
   archivos.
3. Abrí el APK e instalá.
4. Verificá el SHA-256 con el archivo `.sha256` adjunto.

## Si venís de la 2.0.0

La 2.0.0 se firmó con una clave de depuración distinta. Android puede pedir
**desinstalar la versión vieja** antes de instalar la 2.1.0. Exportá un backup
desde el menú de la app antes de desinstalar. La 2.0.0 no tiene el chequeo de
actualizaciones, así que este primer salto es manual.

Lo mismo pasa si instalaste el artifact de prueba `codeagenda-debug-apk` de
GitHub Actions: estaba firmado con la clave debug del runner. Desinstalalo y
poné esta 2.1.0 firmada. De ahí en adelante la firma es estable.

A partir de la 2.1.0, las próximas versiones se firman con la misma clave de
release y el panel de actualización va a avisar solo.

## Paquete

- `com.papiromesa.codeagenda`
- Android mínimo: 7.0 (API 24); objetivo: Android 16 (API 36)
