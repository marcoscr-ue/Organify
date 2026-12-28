# Idiomas de Organify · 0.25.0

El globo entre Comandos y Ajustes abre el catálogo. English siempre está disponible. Al descargar un idioma, Organify comprueba el paquete, lo guarda, lo selecciona y recarga la ventana. Guarda las ediciones antes de cambiar. Las demás ventanas aplican la selección al recargarse. Se puede eliminar un idioma instalado. Si está activo, la confirmación ofrece volver al inglés.

## Primer arranque

1. Una elección guardada en el dispositivo tiene prioridad sobre el idioma del sistema.
2. Antes de abrir los datos personales, se comprueba si hay una instalación anterior. En ese caso se instala español automáticamente, incluso con un sistema en inglés. En una instalación nueva también se instala español si el idioma principal es español.
3. En los demás casos se usa inglés. Si no se puede obtener el paquete inicial, la aplicación arranca en inglés y vuelve a intentarlo en el siguiente inicio. Una descarga manual fallida conserva el idioma anterior.

La PWA excluye el catálogo de la precarga normal. Al reemplazar la caché de una versión anterior a 0.25, el service worker prepara temporalmente el índice y el español para el primer arranque sin red. La aplicación limpia esa caché después de inicializar el idioma. La preferencia y los archivos verificados viven en IndexedDB, en `organify-languages`, fuera de las cuentas y de la sincronización.

Windows y Android empaquetan el directorio web. Para que la actualización funcione sin red, la 0.25 incluye una copia del índice y del español en el instalador. Eliminar español borra la instalación del usuario y conserva esa copia de distribución. El generador local solo copia el español. Los nuevos idiomas quedan en el catálogo remoto.

## Publicar una revisión

Sigue la [guía de Cloudflare Pages y GitHub](CLOUDFLARE.md) para el despliegue inicial y las comprobaciones del catálogo público.

- Las llamadas `msg("Open {0}", name)` contienen el texto inglés de respaldo. Traduce la frase completa en [es.json](../catalog/languages/v1/es.json) conservando las variables, que se pueden reordenar. Mantén fuera del catálogo los identificadores, las claves de comandos, el contenido personal y los datos de sincronización.
- Incrementa `revision` en [build.mjs](../catalog/build.mjs). Ejecuta `corepack pnpm --filter @organify/web catalog` y `corepack pnpm test`. El índice usa bytes UTF-8 con saltos LF y SHA-256. Conserva las claves utilizadas por clientes anteriores de la misma serie de catálogo.
- Al integrar los cambios en `main`, Cloudflare Pages publica los archivos de `catalog/dist/languages/v1/` juntos. La verificación detecta entregas parciales o inconsistentes. La confianza en el origen depende del servidor HTTPS. Un cambio incompatible de formato requiere otro directorio de versión.
- Por defecto el gestor consulta el catálogo del propio despliegue. Para servir revisiones independientes, define `VITE_LANGUAGE_CATALOG` antes de compilar o en las variables de GitHub Actions del flujo multiplataforma. Usa la URL HTTPS completa del directorio `languages/v1/`, con acceso público y CORS para los clientes. Las actualizaciones desde versiones anteriores usan la copia local. En una instalación nueva en español se intenta primero la descarga remota y, si falla, la copia local. Las actualizaciones del paquete se ofrecen al abrir el globo.
- Los paquetes son diccionarios de texto de hasta 1 MiB. No admiten código, HTML, permisos ni acceso a datos personales. Un futuro sistema de plugins necesitaría un diseño propio de confianza, permisos y aislamiento.

## Comprobaciones antes de publicar

Ejecuta `corepack pnpm build` y `corepack pnpm preview`. En un perfil nuevo en inglés, verifica que no se pide ningún JSON del catálogo hasta abrir el globo. Comprueba la descarga, el cambio sin red, el borrado del idioma activo y la persistencia tras reiniciar. Repite desde 0.24.0 con datos existentes y el sistema en inglés. Abre la actualización sin red y comprueba que la interfaz está en español y que las tareas conservan su contenido. Repite con los instaladores de Windows y Android.

El historial anterior a 0.25 conserva los textos originales. Los diálogos nativos y los errores que proceden de otras capas pueden utilizar su idioma de origen.
