# Notas de desarrollo de Organify

## Preparar el entorno de desarrollo

Esta guía está pensada para Windows y PowerShell. El código de las fases se trabaja en `dev`; la rama estable es `main`.

### Herramientas para web y PWA

1. Instala Node.js 24 LTS desde [nodejs.org](https://nodejs.org/). Cierra y vuelve a abrir PowerShell.
2. Desde la carpeta del proyecto, activa pnpm mediante Corepack e instala las dependencias:

```powershell
corepack enable
corepack prepare pnpm@10.30.3 --activate
corepack pnpm install
```

3. Comprueba las herramientas:

```powershell
node --version
corepack pnpm --version
```

Se espera Node 24 y pnpm 10.30.3. Si pnpm muestra que bloqueó scripts de instalación, ejecuta `corepack pnpm approve-builds`, selecciona los paquetes de compilación solicitados y vuelve a ejecutar `corepack pnpm install`.

Para desarrollar la versión web:

```powershell
corepack pnpm dev
```

Abre la URL que muestra Vite, normalmente `http://localhost:5173`. Para detener el servidor, pulsa `Ctrl+C`.

### Variables para sincronización opcional

La app funciona sin una cuenta de Supabase. Para incluir un proyecto en la compilación, copia `apps/web/.env.example` a `apps/web/.env.local` y rellena la URL y la clave pública. Reinicia Vite en desarrollo o vuelve a compilar para desplegar en web, Windows o Android. En un alojamiento web que compile el repositorio, define `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en el entorno de compilación.

Si la instalación no incluye un proyecto, abre **Cuenta → Configurar Supabase** e introduce la URL base del proyecto y su clave pública `sb_publishable_…` o `anon`. Usa **Cambiar configuración de Supabase** si necesitas corregir esos datos. El correo y la contraseña se introducen después en el formulario de acceso. Configura la base de datos según la sección **Fase 3**. Reserva `sb_secret_…` y `service_role` para el servidor.

### Nube y sincronización (0.22.0) y compactación del historial (0.23.0)

En un proyecto nuevo y vacío, abre **Inicio → Configurar mi nube → Crear un proyecto**. Copia el SQL y ejecútalo una sola vez en SQL Editor. Crea usuarios con correo confirmado en Authentication → Users. En Organify, abre **Configurar Supabase**, guarda la URL y la clave pública e inicia sesión. Guarda la clave de recuperación al configurar el primer dispositivo.

**Si ya ves las versiones de dispositivos**, aplica [202612160001_task_move.sql](../supabase/migrations/202612160001_task_move.sql) para habilitar los traslados. Es la novena migración de nube. En **Nube y sincronización → Dispositivos → Traslados entre espacios** los administradores pueden copiarla. Los asistentes para instalaciones nuevas y actualizaciones parciales ya la incluyen al final. No es necesario activar la purga.

**Si ya ves Dispositivos y purga definitiva pero no las versiones**, aplica [202612130008_device_versions.sql](../supabase/migrations/202612130008_device_versions.sql) y después la novena en SQL Editor. En Ajustes puedes usar **Copiar migración de versiones**. Abre y sincroniza cada instalación actualizada para registrar su versión. Las que no la comuniquen y los miembros sin instalaciones registradas bloquean la activación de la purga en su espacio. Si ya estaba activa, se pausa hasta que todos sean compatibles.

**Si ya ves Mantenimiento del historial**, aplica [202612130007_device_purge.sql](../supabase/migrations/202612130007_device_purge.sql) y después las migraciones octava y novena. Pulsa **Actualizar**. También puedes copiarlas desde **Activar registro de dispositivos y purga**. La instalación no activa el borrado definitivo.

**Si ya ves el desglose**, ejecuta [202612130006_cloud_compaction.sql](../supabase/migrations/202612130006_cloud_compaction.sql) y después las migraciones séptima a novena en SQL Editor. Pulsa **Actualizar**. También puedes copiarlo desde **Ajustes → Nube y sincronización → Historial → Activar mantenimiento del historial**. La instalación no elimina datos.

**Si ya aplicaste el límite global**, ejecuta [202612130005_cloud_breakdown.sql](../supabase/migrations/202612130005_cloud_breakdown.sql) y después las migraciones sexta a novena. En **Ajustes → Nube y sincronización → Activar desglose de la nube** puedes copiar las cinco juntas. Solo los administradores ven el total, el límite y el desglose.

**Si ya aplicaste la corrección del guardado**, ejecuta [202612130004_cloud_limit.sql](../supabase/migrations/202612130004_cloud_limit.sql) en SQL Editor antes de activar el desglose. La migración convierte el importe global configurado en un límite real. Si no había importe, aplica 500 MB. Antes de ejecutarla, actualiza los dispositivos y comprueba que el importe deja margen para nuevas subidas.

Si aún no la aplicaste, ejecuta [la corrección de guardado](../supabase/migrations/202612130003_cloud_settings_save.sql) antes de la cuarta migración. Si solo ves las estadísticas, empieza por [la migración de cuotas](../supabase/migrations/202612130002_cloud_quotas.sql). El botón **Ajustes → Nube y sincronización → Cuotas → Copiar migración de cuotas** incluye las ocho, desde cuotas hasta traslados.

Si todavía no hay estadísticas, aplica primero las migraciones de sincronización, [espacios compartidos](../supabase/migrations/202611250001_shared_workspaces.sql) y [estadísticas](../supabase/migrations/202612130001_cloud_usage.sql), seguidas de las de cuotas, corrección de guardado, límite global, desglose, compactación, dispositivos, versiones y traslados. Aplica únicamente las que falten. Los avisos push son independientes.

Cada cuenta ve inicialmente su consumo individual. Para habilitar la administración de almacenamiento, entra con la cuenta elegida y abre **Cuotas → ¿Administras este proyecto?**. Copia el SQL generado para esa cuenta y ejecútalo en SQL Editor con permisos de administración. Para retirar el permiso, sustituye el UUID en `delete from public.organify_cloud_admins where user_id = 'UUID';`. La propiedad de un espacio compartido no concede este permiso.

En **Cuotas → Configurar cuotas → Límite de espacio de la nube (MB)** indica un entero positivo en MB decimales (1 MB = 1 000 000 bytes). El límite global es obligatorio. La cuota predeterminada por cuenta puede dejarse vacía. Consulta tu plan antes de elegir las cifras. En **Gestionar almacenamiento → Cuentas** puedes personalizar una cuenta, eximirla de la cuota por cuenta o restaurar la predeterminada. En **Espacios** se configura Personal y cada espacio compartido. Solo se ven nombres de espacios que la cuenta puede descifrar. Otras cuentas acceden a **Gestionar cuotas de mis espacios** y pueden fijar límites dentro de su cuota, salvo los que fije administración.

Solo las cuotas de espacio y cuenta admiten **Solo avisar** o **Límite real**. Miden los bytes del historial cifrado y se aplican al propietario, incluso cuando escribe un invitado. El servidor comprueba todos los límites reales aplicables. La admisión global usa el tamaño actual de PostgreSQL más el contenido cifrado nuevo. No garantiza un máximo físico de disco, ya que las páginas, los índices y otros servicios también consumen capacidad. Un lote rechazado permanece en la cola y puede superar el espacio restante aunque el indicador aún esté por debajo del 100 %. Para reanudar las subidas, amplía el límite. El borrado lógico conserva el historial.

En **Historial → Mantenimiento del historial**, pulsa **Analizar almacenamiento** para ver el ahorro previsto en la cuota. **Liberar espacio** retira versiones sustituidas y fusiona actualizaciones de documentos. El análisis descarga todo el historial activo de Personal y los espacios propios. La compactación automática es opcional, comienza a los siete días y se revisa con las estadísticas mientras la aplicación está visible y desbloqueada. Si falla, reintenta a partir de una hora después. Cada espacio es independiente. Ante una interrupción vuelve a analizar. Para comprobar la convergencia, sincroniza un dispositivo, desconéctalo, edita una nota en él y compacta desde otro. Reconecta y compara ambos con una instalación nueva.

En **Dispositivos → Dispositivos y purga definitiva**, actualiza primero todos los clientes a 0.23.0 y espera a que se sincronicen, incluidos los invitados. El propietario puede activar la purga por espacio y elegir 0, 7, 15 o 30 días (7 inicialmente). El plazo se mide desde la recepción en el servidor de los cambios correspondientes. Los registros compartidos anteriores a la séptima migración toman la fecha de instalación. Sin espera también se exigen las confirmaciones. La purga se ejecuta al liberar espacio manualmente o durante la limpieza semanal si está programada.

Desvincula solo instalaciones identificadas que ya no uses. Cuando vuelvan, abre el registro del espacio y revisa los cambios antes de reconstruir. Las operaciones que afecten a datos ya purgados se conservan localmente en **Cambios archivados en este dispositivo**. Si pierdes un dispositivo, revoca también su sesión en Supabase. Desactivar la purga detiene las limpiezas definitivas futuras y mantiene el bloqueo de subidas antiguas.

Para verificar la instalación en un proyecto de prueba, ejecuta [cloud_usage.sql](../supabase/tests/cloud_usage.sql), [cloud_compaction.sql](../supabase/tests/cloud_compaction.sql), [device_purge.sql](../supabase/tests/device_purge.sql), [cloud_quotas.sql](../supabase/tests/cloud_quotas.sql) y [task_move.sql](../supabase/tests/task_move.sql) en SQL Editor. Las pruebas usan transacciones con reversión. Comprueba también estos casos en la aplicación.

1. Sin proyecto, descarta la tarjeta de Inicio y recarga. Abre el panel desde el pie de la barra lateral en escritorio y desde el menú móvil. Comprueba que se puede ocultar y volver a mostrar desde Ajustes.
2. Con una cuenta administradora y sin límite global previo, comprueba que aparecen 500 MB globales y que puedes definir 50 MB por cuenta. Dejar vacío el límite global debe impedir guardar. Alterna entre **Mi cuenta** y **Nube global** con la flecha y recarga. Verifica que **Resumen de la barra lateral** en Ajustes conserva la selección. Prueba una cuenta normal invitada a un espacio. Solo debe ver su consumo y los espacios de su propiedad cuentan para su cuota. Comprueba los avisos al 80 % y 95 %. Retira el acceso del miembro desde Gestionar acceso y actualiza las estadísticas.
3. Sin la migración de estadísticas, intercambia cambios entre 0.21.0 y 0.22.0. Genera cambios sin conexión en ambas, aplica la migración y reconecta en distinto orden. Comprueba que se conservan los datos, que las colas se vacían y que se muestran las estadísticas al actualizar.

## Comprobar cambios

Desde la raíz:

```powershell
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
```

Para abrir localmente la compilación web:

```powershell
corepack pnpm preview
```

La salida web se genera en `apps/web/dist`. Cambiar el puerto de `preview` crea otro origen y, por tanto, una base IndexedDB independiente.

## Preparar compilación de escritorio para Windows

Tauri compila Rust y la aplicación web. Instala lo siguiente:

1. **Rust estable** con [rustup](https://www.rust-lang.org/tools/install). En el instalador de Windows acepta la opción predeterminada de Visual Studio C++ Build Tools si te la ofrece.
2. **Microsoft C++ Build Tools** desde [Visual Studio Downloads](https://visualstudio.microsoft.com/visual-cpp-build-tools/). En Visual Studio Installer, marca la carga **Desarrollo para el escritorio con C++**. Unreal Engine puede haber instalado componentes compatibles, pero si Rust informa que falta `link.exe` o el compilador, verifica esta carga.
3. **Microsoft Edge WebView2 Runtime**. Windows 11 suele incluirlo. Si Tauri indica que falta, instálalo desde [la página de WebView2](https://developer.microsoft.com/microsoft-edge/webview2/).

Abre una PowerShell nueva y verifica Rust:

```powershell
rustc --version
cargo --version
```

Desde la raíz del repositorio, inicia la app de escritorio para desarrollo:

```powershell
corepack pnpm --filter @organify/desktop desktop:dev
```

Para crear el instalador, cierra primero la app de desarrollo y ejecuta:

```powershell
corepack pnpm --filter @organify/desktop desktop:build
```

El instalador NSIS `.exe` queda en `apps/desktop/src-tauri/target/release/bundle/nsis`. La primera compilación descarga y compila dependencias de Rust, por eso tarda más. La notificación de Windows funciona en una aplicación instalada.

## Preparar compilación Android

Capacitor usa Android Studio para compilar la app. Instala [Android Studio](https://developer.android.com/studio) y, desde SDK Manager, Android SDK Platform 36 y las herramientas recomendadas. Capacitor 8 requiere Android Studio 2025.2.1 o posterior. Para usar un teléfono, activa las opciones de desarrollador y la depuración USB. También puedes crear un emulador en Device Manager.

Desde la raíz, genera el proyecto Android una vez por checkout:

```powershell
corepack pnpm --filter @organify/mobile android:add
```

Para compilar la web, copiarla a Android y abrir el proyecto en Android Studio:

```powershell
corepack pnpm --filter @organify/mobile android:sync
corepack pnpm --filter @organify/mobile android:open
```

En Android Studio, selecciona el teléfono o emulador y pulsa **Run**. Para crear un APK de depuración, usa **Build → Build APK(s)**. Android Studio mostrará la ruta del APK al terminar.

La carpeta `apps/mobile/android` se genera localmente y no se incluye en Git. Conserva los cambios específicos de Android hechos desde Android Studio y repite `android:add` solo si necesitas regenerar por completo el proyecto nativo.

### Publicar todos los artefactos en una release

El workflow **Publicar Multiplataforma** prepara un borrador de GitHub Release con el instalador NSIS y los artefactos del actualizador de Windows. Después adjunta un ZIP de `apps/web/dist` y compila un APK de release firmado, que también añade al mismo borrador.

La descripción del borrador se rellena con los textos de la versión en `apps/web/src/release-history.ts`, el mismo historial que muestra la app, como una lista de cambios. Las notas de las versiones experimentales usan su entrada específica si existe o la versión base. Publicar Android y Publicar PWA incluyen los cambios aplicables a esas plataformas. Al completar un borrador existente, se rellena la descripción si está vacía y se conserva si ya contiene texto.

Antes de ejecutar el workflow, añade estos secretos en **Settings → Secrets and variables → Actions**:

- `ANDROID_KEYSTORE_BASE64`: contenido Base64 del archivo `.jks` o `.keystore`.
- `ANDROID_KEYSTORE_PASSWORD`: contraseña del keystore.
- `ANDROID_KEY_ALIAS`: alias de la clave.
- `ANDROID_KEY_PASSWORD`: contraseña de la clave.

Las dos contraseñas deben contener solo caracteres ASCII; puedes usar letras inglesas, números y símbolos ASCII. Deben ser las credenciales de la misma clave que utilizaste para firmar la APK que ya probaste.

En PowerShell puedes convertir el keystore a Base64 para pegarlo como secreto:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\ruta-segura\organify-release.jks")) | Set-Clipboard
```

El workflow usa el número de versión de `apps/mobile/package.json` como `versionName` y deriva un `versionCode` creciente de la versión semántica. La compilación Android apunta el actualizador al manifiesto `android.json` de la última release publicada. Este manifiesto enlaza al APK firmado de su versión. Mantén la misma clave de firma en todas las versiones.

Ejecuta **Actions → Publicar Multiplataforma → Run workflow** desde la rama que contiene la versión que quieres publicar. Cuando terminen los trabajos, abre el borrador, comprueba que aparecen el instalador de Windows, `latest.json`, `Organify-PWA-v<versión>.zip` y `Organify-android-v<versión>.apk`, y publica la release. GitHub añade automáticamente los enlaces **Source code (zip)** y **Source code (tar.gz)** al publicar la release.

### Publicar una sola plataforma

En Actions también están **Publicar Windows**, **Publicar Android** y **Publicar PWA**. Cada uno compila únicamente esa plataforma y adjunta sus archivos al borrador `v<versión>`. Puedes ejecutar varios para completar el mismo borrador desde el mismo commit. La publicación final sigue siendo manual. PWA genera un ZIP listo para alojar; el workflow no despliega el sitio.

Para un parche exclusivo de Windows, incrementa la versión en el paquete desktop, Tauri y Cargo y ejecuta **Publicar Windows**. El borrador usa la versión superior de Windows y conserva el `android.json` de la última release publicada. Comprueba que el borrador contiene el instalador firmado, `latest.json` con la versión de Windows y `android.json` con el enlace al APK anterior. Publícalo como release estable y selecciónalo como **Latest release** para que lo detecten los clientes existentes. El campo `releaseLabel` del paquete desktop establece el nombre visible del parche en GitHub.

Para la siguiente release común, alinea los paquetes web, desktop y mobile, Tauri y Cargo con una versión superior a la de Windows. Los workflows rechazan una release ya publicada y una etiqueta que apunta a otro commit.

Windows y Android consultan `releases/latest/download`. Conserva `latest.json` y `android.json` en la release marcada como **Latest release** para que ambos puedan detectar actualizaciones. Las prereleases quedan fuera de ese enlace.

Para preparar una versión experimental de Windows, mantén la versión base en web y móvil, y añade un sufijo SemVer como `-beta.1` a esa misma versión en el paquete desktop, Tauri y Cargo. Ejecuta **Publicar Windows**, comprueba que el borrador está marcado como prerelease y publica el instalador firmado con su `latest.json`. Conserva la misma clave de firma que para las versiones estables. Las instalaciones con **Ajustes → Avanzado → Probar actualizaciones experimentales** activado consultan las prereleases públicas del repositorio y eligen la versión de Windows más alta que supere a la instalada.

## Qué reconstruir cuando cambia la app

- **Código web, estilos o dependencias compartidas:** ejecuta las comprobaciones y recompila el destino que quieras usar. Para PWA, `corepack pnpm build` y vuelve a desplegar el contenido de `apps/web/dist`. Para Android, ejecuta `android:sync` y luego **Run** o genera un APK nuevo. Para Windows, ejecuta `desktop:build` de nuevo.
- **Cambios de Rust o configuración de Tauri:** vuelve a ejecutar `desktop:dev` para desarrollo o `desktop:build` para generar un instalador actualizado.
- **Cambios en plugins, permisos o configuración nativa de Android:** ejecuta `android:sync` y recompila desde Android Studio. Un cambio solo web también requiere `android:sync`, porque copia la nueva compilación web al proyecto Android.
- **Cambios de base de datos local:** Dexie actualiza la IndexedDB al abrir la app según sus versiones de esquema. No es necesario regenerar Rust ni Android por ese motivo, aunque cada plataforma guarda sus datos por separado.
- **Cambios SQL de Supabase:** aplica la nueva migración en el proyecto Supabase. No se empaquetan dentro del instalador.

No hace falta regenerar el proyecto Android ni reinstalar Rust por cada cambio. Sí hay que generar una nueva compilación/instalador/APK para que una versión distribuida incluya los cambios. Los proyectos generados y directorios `target` son artefactos locales e ignorados por Git.

## Fase 1 · MVP local

### Verificar la v0.19.0

1. En Todas, añade dos tareas seguidas con Enter y otra con Añadir. La captura queda vacía y enfocada, sin abrir el editor. Desde un botón de la lista, pulsa N y escribe inmediatamente: debe conservar la primera letra. S debe alternar la barra lateral; comprueba también el menú móvil. Ambos atajos se pueden reasignar desde Ajustes y se ignoran mientras se escribe en un campo.
2. Edita el título y la descripción en bloques de una tarea y pulsa Cancelar, cierra con la X o pulsa Escape. Al reabrir, solo debe aparecer lo guardado. Repite con Guardar y recarga para comprobar persistencia. Activa Guardar notas de tareas al vuelo y verifica que solo la descripción se guarda mientras escribes, como indica el ajuste. Con dos clientes, edita notas concurrentes y comprueba que Guardar conserva ambos cambios y Cancelar conserva solo los cambios remotos.
3. Pulsa M con el cursor sobre una tarea de la lista para marcarla y repite para desmarcarla. También puedes hacerlo desde el menú de la tarea. La etiqueta en cursiva «Marcada» debe aparecer junto al selector de estado. Reasigna el atajo en Ajustes y comprueba la tecla nueva. Marca tareas de distintos proyectos. Filtra para ocultar alguna y abre Comandos → Borrar tareas marcadas: la confirmación debe contar también las ocultas. Cancela y comprueba que no desaparecen. Confirma en un espacio de pruebas, cambia de espacio y verifica que la selección se reinicia.
4. Ordena por fecha, nombre y estado en ambos sentidos. Las tareas sin fecha van al final; el nombre usa orden español y numérico. Recarga para verificar la preferencia. Prueba los controles a 390 px de ancho.
5. Duplica una tarea con notas en bloques, propiedades y repetición. Edita la copia y comprueba que el original no cambia. Duplica una rutina con checks y verifica que la copia comienza sin checks ni historial. Duplica un evento desplazado: revisa sus datos y guarda una nueva ocurrencia o añade una repetición independiente.
6. Crea un proyecto de pruebas con tareas, rutinas y una serie de eventos con varios tramos. Usa Borrar proyecto desde el sidebar y desde Inicio. Cancelar conserva todo; confirmar elimina el proyecto y su contenido, sin afectar a otros proyectos. Sincroniza con otro cliente para comprobar los borrados y la retirada de recordatorios locales.
7. Activa Mostrar botón flotante para volver arriba, baja en una página larga y pulsa el círculo inferior derecho. Abre Notas de lanzamiento y desplaza el historial derecho hasta versiones antiguas: el índice izquierdo debe mantener visible la versión activa o la cabecera de su grupo, sin expandir grupos cerrados. Los grupos abiertos manualmente deben permanecer abiertos al seguir leyendo.
8. Comprueba en Ajustes las descripciones de tareas, rutinas y eventos: E edita, R renombra, C pide confirmación de borrado, D duplica y N crea en la sección activa. Prueba D/C sobre tareas en lista/tablero/calendario, rutinas en su panel y eventos en agenda/calendario, bajo el cursor y con foco de teclado. En eventos repetibles, E/R/C deben pedir el alcance. Las vistas previas no muestran Duplicar; los menús de los elementos sí. Cancelar la copia editable de un evento no debe crear un evento nuevo. Los atajos no se ejecutan mientras se escribe ni en ventanas modales.
9. Simula preferencias antiguas con `delete: "d"` y sin `duplicate`: borrar debe pasar a C y duplicar a D. Las teclas personalizadas y las acciones desactivadas se conservan; si una tecla nueva ya está personalizada para otra acción, la acción nueva queda sin asignar. Una configuración que ya contiene `duplicate` no se migra otra vez.

Los tests de repositorios usan `fake-indexeddb` como dependencia exclusiva de desarrollo; comprueban cascadas, reconstrucción en otro cliente, notas independientes y reversión de la transacción si fallan las notas. No se incluye en web, Windows o Android.

### Verificar la vista previa y el borrado de tareas hechas (0.23.2)

1. Abre una tarea con título largo. Completa y reabre con el círculo junto al título. Verifica la marca verde y el tachado solo en estado Hecha.
2. En un espacio de prueba, deja una tarea pendiente y dos hechas en proyectos distintos. Oculta una con un filtro. Usa **Comandos → Borrar tareas hechas** y comprueba el recuento. Cancela y repite. Reabre una de las hechas desde otra ventana antes de confirmar. Comprueba que se conserva junto con la pendiente.

### Verificar la decoración de Navidad (0.23.2)

1. Con fecha local del 15 de diciembre al 13 de enero, comprueba las guirnaldas, el copo de Hoy y el paisaje en ambos temas. Prueba la barra lateral móvil y un título largo. En Windows, arrastra la ventana desde el paisaje.
2. Marca **Ajustes → General → Decoración de Navidad → Reducir movimiento** y recarga. Verifica que las luces y el paisaje quedan fijos. Repite con la casilla desmarcada y la reducción de movimiento del sistema activada. Desmarca **Decoración de Navidad**, recarga y comprueba que desaparecen todos los adornos.
3. Vuelve a activar la opción. Simula el paso del 13 al 14 de enero y verifica que desaparece la decoración sin cambiar la preferencia.
4. En un perfil de prueba nuevo, abre Organify el 24 de diciembre y cierra la felicitación. Recarga y vuelve a abrir el 6 de enero. No debe repetirse hasta la siguiente temporada. Comprueba también una primera entrada con la decoración desactivada y otra en una ventana flotante.
5. Si hay notas de lanzamiento pendientes, comprueba que se muestran en la misma tarjeta que la felicitación. Ocultar las notas automáticas solo afecta a las notas.

### Verificar las notas de Android y PWA (0.23.2)

1. Usa una compilación de producción. En un perfil de prueba nuevo comprueba que la instalación inicial no abre las notas y que el historial sigue en el botón de versión.
2. Actualiza desde la 0.23.1 conservando los datos. En la PWA, aplica la actualización para cargar la compilación nueva. En Android, abre el APK actualizado. Las notas deben aparecer una vez. Cierra y vuelve a abrir para comprobar que no se repiten.
3. En una actualización posterior, marca **Ocultar las notas automáticas**. Comprueba que otra actualización respeta la selección y que se mantiene el acceso al historial. Reactiva **Ajustes → General → Mostrar las notas de lanzamiento automáticamente**. Las notas deben volver con la siguiente versión, sin repetir las de la actual.

### Verificar Inicio, Hoy y atajos (0.23.1)

1. Selecciona **Todos los espacios** desde Inicio. Abre Hoy y vuelve con el logotipo. Comprueba que se conserva la selección. Crea un proyecto en el espacio de prueba desde Inicio y comprueba su origen al abrir su tarjeta.
2. Cambia el título de una sola repetición de hoy. Comprueba el título en Inicio y en Hoy, el título original en la siguiente fecha y la exclusión de repeticiones canceladas. Completa la última casilla de una rutina en Hoy y comprueba que sale de la lista. Revisa las tareas recurrentes de hoy.
3. En el calendario conjunto, comprueba a 390 px que se lee la hora completa con títulos largos. Desactiva **Ajustes → General → Ocultar nombres de espacios en el calendario**. Verifica los nombres en tareas y eventos.
4. Activa **Abrir el editor al crear**. Crea una tarea con Enter, guarda y pulsa el atajo de nueva tarea. Comprueba que se enfoca la captura vacía. Repite con Cancelar y Escape. Con la opción desactivada, comprueba que puedes seguir escribiendo tras crear.
5. Reasigna Editar y desactiva un atajo. Comprueba ambas preferencias sobre la lista y dentro de la vista previa. Prueba también renombrar, etiquetar, marcar, duplicar y borrar. Al escribir en el editor o en otro diálogo no deben dispararse atajos de la tarea.
6. En **Todos los espacios → Reordenar proyectos**, mueve un espacio y despliega otro para reordenar sus proyectos. Oculta un proyecto y un espacio con el ojo. Guarda y comprueba que siguen en Inicio y que «Mostrar más» respeta la selección. Contrae un grupo en la barra lateral y vuelve a entrar tras recargar. Recupera los ocultos desde el mismo menú.
7. Abre una tarea de **Tareas para hoy** y otra de **En curso** desde Inicio. Edita el título con el atajo configurado y comprueba que solo cambia la tarea del espacio elegido.
8. Con cuatro tareas para hoy en Personal y otra en un espacio compartido, comprueba que Inicio muestra las cinco en **Todos los espacios**. Completa una y comprueba el total y las cuatro pendientes. Desde la agenda del panel, abre una repetición y edita solo esa fecha. Revisa que el resto de la serie conserve su título.
9. En **Inicio → Tu panel personal → Personalizar**, activa **Rutinas pendientes**, guarda y recarga. Con **Todos los espacios**, marca y desmarca un paso de una rutina compartida, comprueba el avance en Hoy y termina el ciclo desde Inicio. La rutina debe salir del panel hasta su siguiente ciclo. Repite con una rutina semanal y comprueba que puedes desactivar el módulo.
10. En **Personalizar**, arrastra **Agenda** al principio y baja otro módulo con las flechas. Oculta un módulo intermedio, guarda y recarga. Verifica el orden y reactívalo en la misma posición. Prueba también que Cancelar y Escape descartan los cambios.

### Verificar la vista conjunta y los traslados (0.23.0)

1. Crea tareas con notas y etiquetas en Personal y en un espacio de prueba. Selecciona **Todos los espacios**. Comprueba los nombres en Lista y Tablero. En Calendario compruébalos con la opción de ocultarlos desactivada. Completa y reabre una tarea desde la vista previa. Reprograma otra arrastrándola y revisa los cambios en su espacio.
2. Prueba **Mover a otro espacio** en ambos sentidos, con y sin proyecto de destino. Verifica las notas, etiquetas y tiempos tras sincronizar otro dispositivo. Ejecuta `corepack pnpm exec vitest run packages/storage/test/repositories.test.ts apps/web/src/task-move.test.ts` para comprobar fallos de cuota, reinicios, pérdida de respuesta y ediciones concurrentes. En una base desechable ya migrada ejecuta [task_move.sql](../supabase/tests/task_move.sql) para verificar la reversión de la transacción completa. Prueba también una edición de la descripción sin conexión en otro dispositivo y pulsa **Recuperar en origen** cuando se sincronice.
3. En **Ajustes → General**, oculta etiquetas y desactiva confirmaciones. Verifica que el filtro y la edición de etiquetas siguen disponibles. Recarga y comprueba ambas preferencias a 390 px.
4. En **Importar y exportar**, alterna las dos acciones y cambia de origen. En **Nube y sincronización** comprueba las secciones disponibles según la cuenta y las migraciones instaladas.

### Verificar captura y edición local

1. Captura «Tarea noche» con los valores iniciales y comprueba el título literal en **Sin fecha**. Activa **Ajustes → General → Detectar fechas en la captura rápida**. Crea un proyecto y captura «Reunión con Ana mañana a las 10:00». Comprueba que el título queda en «Reunión con Ana» y la fecha aparece en **Próximas**. Crea «Comprar pan» y comprueba **Sin fecha**.
2. Abre la tarea, edita el título o las notas y guarda. Puedes cambiar el proyecto desde el detalle.
3. Cambia el estado en la lista o marca la tarea como completada con el círculo.
4. Abre la paleta con **Ctrl+K** y escribe «Ir a Todas». Recarga y comprueba que se conservan los proyectos, las notas y los estados.
5. Elimina una tarea, confirma y recarga. Debe desaparecer de la lista.
6. Cambia a **Tablero** y arrastra una tarjeta a otra columna. Abre **Calendario** para ver las tareas con fecha y arrástralas para reprogramarlas.

Los datos se guardan en IndexedDB del navegador. Dexie queda encapsulado en `@organify/storage`. Los repositorios usan UUIDv7, claves de orden de `fractional-indexing` y borrado lógico.

## Fase 3 · Sincronización cifrada

En un proyecto Supabase de pruebas, aplica las migraciones de `supabase/migrations` desde **SQL Editor**, primero `202611150001_sync.sql` y luego `202611160001_sync_protocol.sql`. Si el proyecto ya tenía sincronización, aplica solo las migraciones pendientes. En **Authentication → Users**, crea un usuario con correo y contraseña y configura la conexión desde **Cuenta** o mediante las variables descritas arriba.

En **Sincronización**, conecta el primer dispositivo con una frase de cifrado distinta de la contraseña de acceso y de al menos 12 caracteres. Marca **Configurar el primer dispositivo** y guarda la clave de recuperación. En un segundo perfil de navegador, inicia sesión con la misma cuenta y desbloquea con la frase o la clave.

Para verificar el desbloqueo automático, marca **Mantener sesión iniciada** al acceder y **Recordar el desbloqueo en este dispositivo** al introducir la frase de cifrado. Recarga y comprueba que el indicador de Cuenta vuelve al estado verde. Pulsa **Olvidar desbloqueo** y recarga de nuevo. La sesión seguirá abierta y la app pedirá la frase o la clave de recuperación.

Para probar la convergencia, desconecta ambos perfiles, cambia el título en uno y las notas en el otro, reconéctalos y comprueba ambos cambios desde un tercer perfil. Las tareas siguen disponibles localmente sin red.

Para probar varias cuentas, empieza con datos ya guardados y cambios pendientes de la primera. En **Cuenta → Añadir otra cuenta**, inicia sesión con la segunda y desbloquea el cifrado. Comprueba que se abren su espacio Personal y sus espacios compartidos. Crea una tarea, recarga y vuelve a la primera desde **Cuenta → Cambiar de cuenta**. Comprueba que conserva sus tareas y que se envían los cambios pendientes. Una frase incorrecta deja abierta la base anterior.

Guarda la sesión y el desbloqueo de ambas cuentas y cambia entre ellas. **Mantener sesión iniciada** y **Recordar el desbloqueo en este dispositivo** están activados inicialmente. El selector restaura la sesión y abre la cuenta con un solo paso. Comprueba el cambio A → B → A, la recarga en B y la vuelta a A sin introducir credenciales. Si desmarcas mantener sesión, puedes volver a esa cuenta durante la ejecución actual y necesitarás acceder otra vez después de recargar. Si una sesión caduca o se revoca, vuelve a iniciar sesión con el correo que aparece en el formulario. Pulsa **Olvidar desbloqueo** para volver a pedir solo la frase, o **Cerrar sesión y olvidar desbloqueo** para retirar ambos de esa cuenta. Comprueba que las otras cuentas siguen accesibles. Las ventanas independientes de Windows conservan la cuenta con la que se abrieron. Los avisos que procesa la ventana principal pertenecen a la cuenta abierta. Android puede entregar en segundo plano los avisos genéricos que ya estaban programados para otra cuenta.

La sincronización cifra el contenido que sale del dispositivo. IndexedDB conserva las tareas legibles localmente. La edición colaborativa con Yjs corresponde a la Fase 5.

## Fase 4 · PWA y recordatorios

### Instalar la PWA

Ejecuta `corepack pnpm build` y `corepack pnpm preview`. Abre la URL que indique Vite. En Chrome, usa el icono de instalación junto a la barra de direcciones, busca **Instalar Organify** en el menú o pulsa **Instalar Organify** en **Ajustes → General**. En iPhone y iPad, abre la web en Safari, toca **Compartir → Añadir a pantalla de inicio** y abre la app desde el icono. Para que funcione sin conexión, abre la app online al menos una vez para que se active el service worker. Un despliegue público requiere HTTPS.

Al desplegar una versión nueva, la PWA abierta muestra **Hay una versión nueva de Organify**. **Actualizar** activa el nuevo service worker y recarga la app. La comprobación se repite al volver a primer plano cada 15 minutos como máximo.

### Probar recordatorios

Abre el editor de una tarea, elige una hora futura en **Recordatorio en este dispositivo** y pulsa **Guardar**. Concede el permiso si se solicita. El aviso usa un texto genérico en la pantalla bloqueada. Para cancelar el aviso, pulsa **Quitar recordatorio** y **Guardar**. En Chrome y Windows deja la app abierta, salvo que actives los avisos push. En Android puede llegar en segundo plano y el ahorro de batería puede retrasarlo. Los recordatorios son puntuales por tarea y dispositivo. Al pulsar el aviso se abre la tarea.

En **Eventos**, crea una cita repetible con un inicio próximo y elige un **Recordatorio**. Usa **Permitir avisos en este dispositivo** si aparece. Desplaza una ocurrencia desde el calendario, cancela otra y corta la serie desde una tercera. Comprueba que se programa el nuevo aviso de la primera y se retiran los demás. Para probar una excepción al recordatorio, edita **Solo este evento** y elige **Sin recordatorio**. Un evento de día completo toma como referencia las 09:00 del primer día en la zona local.

En la PWA con push activo, repite la prueba con la app cerrada después de que se hayan sincronizado los avisos. El texto del aviso es genérico. Al pulsarlo, la PWA abre la ocurrencia si sigue disponible. La ventana de programación de 30 días se renueva con la app en marcha. Si mueves o cancelas el evento desde otro dispositivo, el cambio se aplica cuando sincroniza el dispositivo que tenía programado el aviso.

### Avisos push con la app cerrada (PWA en Android e iOS)

Los avisos push permiten que la PWA reciba recordatorios cerrada en Android (Chrome, Edge, Firefox), en escritorio y en iPhone o iPad con iOS/iPadOS 16.4 o posterior. En iOS solo funcionan desde la app añadida a la pantalla de inicio. Las apps de Windows (Tauri) y Android (Capacitor) siguen usando sus avisos nativos.

El servidor guarda la suscripción push de cada dispositivo y la hora de cada recordatorio con un identificador aleatorio. No recibe el título ni el identificador de la tarea. El aviso muestra el texto genérico de siempre. Se activan por dispositivo y requieren la sesión iniciada en **Cuenta**, sin necesidad de desbloquear el cifrado. Para mantener la lista del servidor al día, marca **Mantener sesión iniciada**.

#### Desplegar en Supabase

Se hace una vez por proyecto Supabase, que ya debe tener aplicadas las migraciones de la Fase 3. Los comandos se ejecutan desde la raíz del repositorio y funcionan en la terminal de macOS (zsh) y en PowerShell, salvo donde se indica. La [CLI de Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started) se usa con `npx supabase` sin instalar nada. También puedes instalarla con `brew install supabase/tap/supabase` en macOS o `scoop install supabase` en Windows y escribir `supabase` en lugar de `npx supabase`. La CI no necesita nada de esto: solo comprueba, prueba y compila el código, igual que antes.

1. Inicia sesión y enlaza el proyecto. El `ref` es el subdominio de `https://<ref>.supabase.co`:

   ```sh
   npx supabase login
   npx supabase link --project-ref <ref>
   ```

2. Aplica `supabase/migrations/202611240001_push_reminders.sql` desde **SQL Editor**. No uses `supabase db push`: las migraciones anteriores se aplicaron a mano y la CLI intentaría ejecutarlas otra vez. Comprueba en **Table Editor** que existen `push_subscriptions` y `push_reminders`.

3. Genera las claves VAPID y el secreto del cron:

   ```sh
   node supabase/generate-push-keys.mjs > supabase/functions/.env
   ```

   En Windows PowerShell 5.1, `>` guarda el archivo en UTF-16 y la CLI no lo lee bien. Usa en su lugar `node supabase/generate-push-keys.mjs | Set-Content -Encoding ascii supabase/functions/.env`.

   Abre `supabase/functions/.env` y completa la última línea con un contacto, por ejemplo `ORGANIFY_VAPID_SUBJECT=mailto:avisos@ejemplo.com`. Apple rechaza los avisos sin él. El archivo está en `.gitignore`. Guarda una copia segura: si cambias las claves, cada dispositivo se vuelve a suscribir al abrir la app.

4. Sube los secretos y despliega la función sin verificación de JWT. El `GET` solo devuelve la clave pública y el `POST` comprueba el secreto del cron por su cuenta. Si la CLI pide Docker para empaquetar la función, añade `--use-api`:

   ```sh
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy organify-push --no-verify-jwt
   ```

   Comprueba la función. En PowerShell, escribe `curl.exe` en lugar de `curl`:

   ```sh
   curl https://<ref>.supabase.co/functions/v1/organify-push
   # {"publicKey":"B..."}
   curl -i -X POST https://<ref>.supabase.co/functions/v1/organify-push
   # HTTP/2 401: falta el secreto del cron
   ```

5. Copia `supabase/push-schedule.sql`, sustituye la URL de la función y el valor de `ORGANIFY_PUSH_CRON_SECRET` y ejecútalo en **SQL Editor**. No guardes en Git la copia con los valores reales. Si no se pueden crear las extensiones, activa `pg_cron` y `pg_net` en **Database → Extensions** y vuelve a ejecutarlo. Al cabo de dos minutos, comprueba que el cron funciona:

   ```sql
   select status, return_message, start_time
   from cron.job_run_details order by start_time desc limit 5;

   select status_code, content
   from net._http_response order by created desc limit 5;
   ```

   Debe aparecer `succeeded` y respuestas `200` con `{"processed":0}`. Un `401` indica que el secreto del cron no coincide con el de la función. Para repetir el script, borra antes lo creado, porque Vault no admite nombres repetidos:

   ```sql
   select cron.unschedule('organify-push-reminders');
   select cron.unschedule('cleanup-cron-job-run-details');
   delete from vault.secrets where name in ('organify_push_url', 'organify_push_cron_secret');
   ```

   `supabase/push-schedule.sql` programa también `cleanup-cron-job-run-details` para borrar a diario los registros antiguos de `cron.job_run_details` (que crece ~1.440 filas al día). Consulta [SUPABASE.md](SUPABASE.md) para la guía inicial y la limpieza de instalaciones existentes.

6. Despliega `apps/web/dist` por HTTPS, o el ZIP del workflow **Publicar PWA**. No necesita variables nuevas.

#### Probar los avisos push

Activa los avisos en cada dispositivo:

- **Android y escritorio:** inicia sesión en **Cuenta** con **Mantener sesión iniciada**, marca **Ajustes → General → Recibir recordatorios con la app cerrada** y concede el permiso.
- **iPhone y iPad (iOS 16.4 o posterior):** abre la web en Safari y toca **Compartir → Añadir a pantalla de inicio**. Abre la app desde el icono, inicia sesión y activa la casilla. Desde Safari sin instalar, la casilla aparece desactivada.

Programa un recordatorio dentro de dos o tres minutos y cierra la app por completo. El aviso debe llegar en el minuto siguiente a la hora elegida. Al pulsarlo se abre la tarea. Si la app sigue abierta, el aviso local retira el recordatorio del servidor. Si ambos coinciden en el mismo minuto, comparten etiqueta y el segundo sustituye al primero sin volver a sonar. Desactiva la casilla o cierra sesión para retirar la suscripción del servidor.

Si no llega:

- En **Edge Functions → organify-push → Logs**, comprueba si el servicio push rechazó el envío y con qué código.
- Desde **SQL Editor**, comprueba que el recordatorio está en `push_reminders`.
- En Android, revisa el permiso de notificaciones del navegador y el ahorro de batería.

En Chrome de escritorio puedes probar el service worker sin servidor desde **DevTools → Application → Service workers → Push**: debe aparecer el aviso genérico.

#### Desactivar los avisos push

Para dejar de enviar avisos, ejecuta `select cron.unschedule('organify-push-reminders');`. La app sigue funcionando y los recordatorios vuelven a ser solo locales. Para retirarlo todo, borra también la función desde el panel y las tablas `push_reminders` y `push_subscriptions`.

### Probar las ventanas independientes de Windows

Abre dos tareas con **Abrir en ventana** desde la lista o desde el detalle. Edita una tarea en su ventana y comprueba el cambio en la lista principal. Prueba también el botón desde **Tablero** y **Calendario** con un proyecto seleccionado. El Calendario independiente abre en la fecha y vista que estabas consultando.

Pulsa **Minimizar a la bandeja del sistema** y comprueba que la ventana principal desaparece de la barra de tareas. Busca el icono de Organify en el área de notificación de Windows, también accesible desde **Mostrar iconos ocultos**. Comprueba que puedes restaurar la ventana con un clic en el icono o con **Abrir Organify** en su menú contextual.

En una instalación de Windows, programa un recordatorio y activa **Ocultar en la bandeja al cerrar y seguir recibiendo recordatorios** en **Ajustes**. Cierra la ventana principal con la X y comprueba que el aviso aparece mientras está oculta. Prueba que **Salir de Organify** en el menú de la bandeja cierra la app, incluidas sus ventanas independientes. Desactiva el ajuste de bandeja y comprueba que la X vuelve a cerrar la app.

Activa **Iniciar con la ventana maximizada** y vuelve a abrir Organify. Activa **Abrir las tareas en ventanas independientes** y prueba a abrir una tarea desde la lista, el tablero y el calendario. Usa el atajo de edición y crea una tarea desde la captura rápida para comprobar que el editor abre en su propia ventana.

En **Ajustes → General**, selecciona otra **Vista al entrar a un espacio de trabajo** y entra en un espacio desde una tarjeta de Inicio. Comprueba que **Ocultar los iconos de estado de las tareas** oculta las marcas en lista y tablero, y que cambiar el **Tamaño de letra** se aplica en Windows y web al instante y tras volver a abrir la app.

## Probar Rutinas

- Crea una rutina semanal de dos pasos y márcalos desde **Hoy** y desde el detalle en **Rutinas**. Comprueba que la racha sube una vez y vuelve al valor anterior al desmarcar un paso.
- Cambia los pasos o la frecuencia y comprueba que la checklist actual se mantiene hasta cerrar el ciclo. La pausa y la reanudación también se aplican al próximo ciclo.
- Con la misma cuenta en dos dispositivos, sincroniza la rutina, desconecta ambos y marca un paso distinto en cada uno. Al reconectar, deben verse ambos pasos y una sola finalización del ciclo.
- Sincroniza una cuenta de prueba que tenga rutinas con un cliente 0.9.0 y crea una tarea en ese cliente. Comprueba que la tarea llega a la 0.10.0. Actualiza el cliente 0.9.0 y comprueba que aparecen las rutinas y sus marcas.

## Espacios compartidos

Aplica `supabase/migrations/202611250001_shared_workspaces.sql` desde **SQL Editor** tras las migraciones anteriores. Usa un proyecto de Supabase de pruebas y dos cuentas con el correo confirmado para probar la colaboración.

1. Desde **Cuenta**, conecta ambas cuentas al mismo proyecto y desbloquea el cifrado en dos perfiles de navegador distintos.
2. En el primer perfil, abre **Espacios compartidos → Crear espacio**. Crea un proyecto y una tarea con descripción dentro del espacio nuevo. Abre de nuevo **Espacios compartidos → Gestionar acceso** y genera una invitación para el correo de la segunda cuenta.
3. Comparte el código por un canal privado y pégalo en **Espacios compartidos → Aceptar invitación** desde la segunda cuenta. Comprueba que aparecen el proyecto, la tarea y la descripción. El código está ligado al correo, dura 48 horas y se consume al aceptarlo. Generar otro código para el mismo correo invalida el anterior.
4. Con los dos perfiles abiertos en el espacio compartido, desconecta ambos, cambia el título en uno y el estado en el otro. Al reconectar, comprueba que ambos cambios llegan y que **Personal** conserva sus propios proyectos y tareas. Prueba también la sincronización de **Personal** entre clientes 0.15.x y 0.16.0.
5. Retira el acceso de la segunda cuenta desde **Gestionar acceso**. Comprueba que el espacio deja de aparecer en esa cuenta cuando vuelve a contactar con el servidor. Si la vuelves a invitar, comprueba que los cambios pendientes de su alta anterior no se reenvían.

Los espacios compartidos incluyen proyectos, tareas, descripciones en bloques, rutinas y eventos. Los recordatorios y las ventanas independientes se usan desde **Personal**. Para recuperar los espacios compartidos después de recargar, inicia sesión y desbloquea el cifrado con conexión. Una vez abierto el espacio, puedes seguir editándolo sin conexión.

Desde un proyecto compartido, abre **Rutinas** y crea una rutina de dos pasos. En **Eventos**, crea una serie repetible. Comprueba que también aparecen en las secciones generales del espacio. Con ambos perfiles desconectados, marca un paso distinto en cada uno y modifica una ocurrencia en uno de ellos. Al reconectar, comprueba que ambos perfiles ven la checklist completa y la excepción del evento. En **Editar → Todos los eventos**, cambia el proyecto de la serie y comprueba que se conservan los tramos y sus excepciones. Al seleccionar **Sin proyecto**, la serie sigue disponible en la sección general del espacio.

Supabase guarda el correo de invitación, la pertenencia al espacio y los registros cifrados. El nombre, el contenido y la clave del espacio se cifran en cliente. La parte del código que abre la clave se comparte directamente con la persona invitada. Al retirar un miembro, Supabase corta su acceso al historial y a las nuevas escrituras. El dispositivo del miembro puede conservar los datos ya descargados y esta versión mantiene la misma clave de espacio.

## Fase 5 · Descripción en bloques

Después de actualizar `dev`, ejecuta `corepack pnpm install` y guarda el
`pnpm-lock.yaml` actualizado junto al código. Para probarlo, arranca con
`corepack pnpm dev`.

- Abre una tarea, pulsa **Editar tarea** y escribe en **Descripción**. Prueba títulos, listas,
  citas y bloques de código. Espera a que aparezca **Guardado en este
  dispositivo** antes de cerrar. El texto de la versión anterior se puede
  consultar en **Nota de texto anterior** y copiar al editor.

Para probar la edición concurrente, actualiza ambos clientes a la Fase 5
y conéctalos a la misma cuenta. Crea una nota con dos párrafos y espera a
que aparezca en ambos. Con los dos clientes sin conexión, edita un párrafo
distinto en cada uno y vuelve a conectarlos. Comprueba que ambos cambios
aparecen en los dos clientes. Yjs fusiona los cambios y su contenido viaja
por la sincronización cifrada existente. Usa la misma configuración de
Supabase de la Fase 3.

## Inicio y creación de proyectos (0.17.0)

- Desde el `+` junto a **Proyectos** en el sidebar o **Añadir proyecto** en Inicio, crea un proyecto con título y color. Comprueba que no admite un título vacío, que Cancelar y Escape cierran sin crear y que el color se conserva al recargar y sincronizar. Repite desde el menú móvil y en un espacio compartido.
- Colapsa el sidebar en escritorio y pulsa el extremo izquierdo a distintas alturas para volver a abrirlo.
- En Inicio, abre **Preferencias** de cada sección y elige de una a cinco filas o **Sin límite**. Comprueba que espacios y proyectos conservan ajustes independientes al recargar y al cambiar el ancho de la ventana. **Ver todos** permite consultar las tarjetas restantes sin cambiar la preferencia. Cierra el desplegable pulsando fuera o con Escape.
- En **Tu panel personal**, comprueba que **Personalizar** muestra el pincel y sigue permitiendo elegir módulos.

- En las ventanas modales, pulsa fuera para cerrarlas igual que con Escape. Comprueba que pulsar su relleno interior o arrastrar desde dentro hacia fuera no las cierra, y que respetan el bloqueo de cierre mientras guardan o borran.

## Portadas y descripciones (0.18.0)

- Las tarjetas tienen **Opciones de …** (tres puntos) a la derecha del título. Abre **Personalizar** desde allí, y en los espacios prueba **Marcar como activo**: debe cambiar el espacio seleccionado manteniendo Inicio. Los clics en la portada, título y descripción siguen entrando en su contenido. Comprueba que el menú se ve completo junto a los límites de la tarjeta y se cierra con Escape o al pulsar fuera.
- En **Ajustes → General → Tarjetas de Inicio**, activa **Desplazar automáticamente las descripciones largas** y usa una descripción de varias líneas: espera tres segundos, comprueba el movimiento lento hasta el final, otra pausa y la vuelta al inicio. Las cortas permanecen quietas. Desactiva el ajuste y comprueba el truncado habitual. Con movimiento reducido en el dispositivo no debe animarse. Prueba también una tarjeta fuera de pantalla y al volver a Inicio.
- Activa **Ocultar etiquetas de las portadas de espacios**: desaparecen la propiedad y «Activo», pero se conserva el círculo morado del espacio seleccionado. En los demás, el círculo gris solo aparece al pasar el ratón o al llevar el foco con el teclado. En móvil usa **Opciones → Marcar como activo**. Desactiva el ajuste para recuperar el aspecto anterior.
- En **Ajustes → General → Tarjetas de Inicio**, activa **Mostrar tareas y pendientes en las tarjetas de proyectos**. En un proyecto con descripción y tres tareas (una completada), deben verse la descripción y una última línea con **3 tareas · 2 pendientes**. Prueba con descripciones largas que se desplacen, descripción vacía y proyectos sin tareas. Desactiva el ajuste: las tarjetas recuperan su altura y comportamiento anteriores.
- Abre **Reordenar proyectos** junto al botón de creación de la barra lateral y cambia **Proyectos visibles por espacio** a 2. Mueve proyectos arrastrándolos y con las flechas, guarda y comprueba el mismo orden en el sidebar y en Inicio tras recargar. **Mostrar más / Mostrar menos** respeta ese orden y el proyecto abierto sigue visible aunque quede fuera del límite. Cancelar, Escape y pulsar fuera descartan el borrador. Prueba otro espacio y el menú móvil; 0 vuelve a mostrar todos. Las prioridades guardadas con la interfaz anterior se recuperan al principio de la lista; los nuevos proyectos aparecen al final. No debe existir la selección de proyectos prioritarios en Ajustes.
- En **Personalizar**, prueba **Mostrar la imagen completa**, el zoom y las posiciones horizontal/vertical con un logotipo por URL. La vista previa y la tarjeta deben coincidir al guardar y tras recargar. **Restablecer encuadre** recupera el relleno centrado. Cancelar descarta los cambios. Repite en proyectos y en espacios, y sincroniza con un segundo dispositivo: solo se guardan los parámetros, sin archivos adicionales.

- En Inicio, pulsa **Personalizar** en Personal y en un espacio compartido. Cambia la descripción y elige una de las cinco imágenes preestablecidas. Guarda y recarga: ambos cambios deben mantenerse. El botón no debe entrar en el espacio ni cambiar el espacio activo. Comprueba también un espacio que no esté seleccionado.
- Cambia a **URL de imagen**, pega una URL HTTP/HTTPS y revisa la vista previa. Una dirección mal formada o un protocolo distinto debe impedir guardar. Una URL válida que no cargue muestra la portada predeterminada. **Restablecer imagen** recupera la portada habitual. Vaciar la descripción debe dejarla vacía después de guardar y recargar.
- Crea un proyecto con descripción y portada; comprueba el resultado en Inicio. Edítalo desde su tarjeta y desde **Proyectos → Opciones → Personalizar** en el sidebar. Cambiar solo el color o el nombre debe conservar los otros campos. Cancelar, Escape y pulsar fuera cierran sin guardar; durante el guardado se bloquea el cierre.
- Repite en móvil, comprobando que el selector de imágenes, la URL y los botones caben sin desplazamiento horizontal. En la PWA de producción, deja que termine la instalación del service worker, desconecta la red, recarga y comprueba las cinco portadas preestablecidas.
- Con dos dispositivos, edita sin conexión la descripción en uno y la portada en el otro. Al reconectar deben conservarse ambos cambios, tanto en Personal como en un proyecto y en un espacio compartido. Los cambios de un espacio no deben aparecer en otro. Todos los miembros pueden personalizar la portada y descripción compartidas.
- Sincroniza con un cliente 0.17.1, cambia allí el nombre o color del proyecto y vuelve a sincronizar con 0.18.0. Deben conservarse la descripción y la portada. Actualiza también ese cliente después de haber recibido las operaciones nuevas: las tarjetas deben recuperar ambos campos sin volver a descargar el historial. No se necesitan migraciones nuevas de Supabase.

## Probar el tablero y las etiquetas

- Pulsa T sobre una tarea bajo el cursor o con foco en Tareas, Tablero y Calendario. Busca una etiqueta, usa las flechas y pulsa Intro para alternarla. Prueba también crear una etiqueta desde el desplegable. Listo, Escape o un clic fuera guardan la selección en una sola actualización de tarea. Comprueba que escribir en un campo no abre el menú y que la T se puede reasignar desde Ajustes.
- En Inicio en móvil, comprueba que el número de proyectos queda a la derecha del título y que Preferencias y Añadir proyecto comparten la siguiente fila. Abre Preferencias en ambos apartados y comprueba que el selector de filas queda dentro de la pantalla.

1. En un espacio de prueba, personaliza el tablero general y el de un proyecto. Crea una columna «En revisión» asociada a «En curso». Añade una tarea con fecha en la columna y comprueba su estado en Tareas y Calendario.
2. Haz clic en una tarjeta para abrirla. Arrástrala desde el título, las etiquetas o el espacio libre para reordenarla o cambiarla de columna. Al soltar o cancelar no debe abrirse el detalle. El botón de tres puntos abre únicamente las opciones. Con foco en la tarjeta, Intro abre la tarea y Espacio inicia el arrastre con flechas. Arrastra una columna y cambia la posición desde sus opciones. Comprueba los límites de tareas, el orden por fecha y el cambio de estado de una columna personalizada.
3. Crea una etiqueta desde el editor. Asígnala también a otra tarea desde su tarjeta. Filtra por varias etiquetas en las tres vistas. Renombra una etiqueta y comprueba que la ven ambas tareas. Archiva, restaura y elimina una columna personalizada eligiendo destino.
4. En móvil, prueba los pliegues y cambia en Vista a una columna por pantalla. Desliza lateralmente, usa el selector y mueve una tarea desde el menú de tarjeta. Toca una tarjeta para abrirla y mantenla pulsada para arrastrarla. Comprueba que deslizar el dedo sin esperar permite desplazarte. Recarga y comprueba las preferencias del dispositivo.
5. Con dos bases locales, intercambia cambios sin conexión y reproduce operaciones en distinto orden. Comprueba la exportación e importación en otro espacio. Ejecuta `corepack pnpm test packages/storage/test/board.test.ts` para los casos de sincronización y recuento de operaciones.

## Calendario y navegación (0.17.1)

- En **Espacio de trabajo**, abre **Tareas / Todas**: solo debe aparecer la lista, sin selector Lista/Tablero/Calendario. Comprueba también Hoy, En curso, Próximas y Sin fecha.
- Abre **Tablero** y **Calendario** desde el sidebar: incluyen las tareas de todos los proyectos y sin proyecto del espacio activo. Calendario incluye también los eventos. Comprueba que crear, editar y mover tareas conserva los cambios en las otras secciones.
- Abre un proyecto: debe ofrecer Tareas, Rutinas, Eventos, Tablero y Calendario como botones independientes. Cada sección incluye solo su contenido. Desde su Tablero o Calendario, pulsa otro proyecto en el sidebar y comprueba que conserva la sección. Pulsa después la sección general del espacio: debe recuperar el conjunto de proyectos y los elementos sin proyecto.
- Desde **Inicio**, entra en un proyecto y abre el calendario del panel. Comprueba que los accesos llevan al alcance correcto. Prueba la navegación en móvil y en espacios compartidos.
- En **Ajustes → General**, elige Tablero o Calendario como **Vista al entrar a un espacio de trabajo**. No debe existir el selector de presentación predeterminada de tareas. Pulsa el cuerpo de una tarjeta de espacio en Inicio, incluida la activa: debe aplicar el destino configurado. El tick cambia el espacio activo manteniendo Inicio. La aplicación principal sigue arrancando en Inicio.
- Actualiza un perfil de 0.17.0 con entrada a Tareas y presentación Tablero o Calendario: la entrada debe abrir la sección independiente equivalente. Cambia después el ajuste a Tareas / Hoy, recarga y comprueba que abre una lista.
- **Intentar conservar ruta al cambiar de espacio de trabajo** se activa por defecto. Cambia desde el breadcrumb estando en Tablero, Calendario, Tareas / Hoy, Rutinas y Eventos: debe conservar la sección y, para tareas, la bandeja. Desde un proyecto debe abrir la sección general equivalente del otro espacio, sin conservar el proyecto. Desactiva el ajuste y comprueba que aplica el destino configurado.
- En Windows, abre Tablero y Calendario en ventana independiente, también desde un proyecto. Comprueba el alcance, la fecha y la vista del calendario, y los atajos para crear y editar tareas.
- Crea una tarea sin duración a las 23:55: solo debe aparecer en ese día en Mes, Semana y Día. Repite con una tarea diaria y con una que solo tenga vencimiento. Una tarea a las 23:55 con duración de 45 minutos debe continuar hasta las 00:40. Mover una tarea sin duración no debe añadirle duración.
- En Tareas, Tablero y Calendario, comprueba que Buscar por título aparece a la izquierda de Filtrar, en la cabecera del panel. En escritorio comparten fila con el título y en móvil los controles ocupan una fila completa, sin desbordamiento. La cabecera móvil ya no muestra el icono central de Organify.
- Crea un evento sin color personalizado y asígnale un proyecto con color. Comprueba que hereda ese color en Calendario y que cambia al cambiar el color del proyecto. Un color personalizado del evento prevalece; quitarlo recupera el color del proyecto. Sin proyecto ni color se usa el color habitual.
- Marca una tarea sin fecha ni duración como En curso: debe aparecer tanto en la sección En curso como en el módulo de Inicio. Repite con fecha futura y día completo. Completarla o devolverla a Pendiente debe retirarla si no está dentro de su intervalo programado. Las tareas pendientes con inicio y duración siguen apareciendo automáticamente durante ese intervalo.
