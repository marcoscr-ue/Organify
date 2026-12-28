# Organify

Organify es una aplicación personal para organizar tareas y proyectos. Puedes ver las mismas tareas en una lista, un tablero Kanban o un calendario, y guardar notas en bloques dentro de cada tarea.

La app funciona sin conexión y guarda los datos en el dispositivo. Si quieres usar tus tareas en varios dispositivos, puedes configurar la sincronización con Supabase. El contenido se cifra de extremo a extremo al sincronizar.

## Trabajar con tareas en la 0.23.0

Si participas en un espacio compartido, elige **Todos los espacios** en el selector superior. La lista, el tablero y el calendario identifican el origen de cada tarea. En la captura rápida puedes elegir dónde guardarla. El destino inicial es Personal. El tablero conjunto agrupa por estado. Para configurar columnas, abre el espacio correspondiente.

Abre una tarea para completarla o reabrirla. En **Mover a otro espacio**, elige el espacio y, si quieres, un proyecto. La tarea conserva sus notas, etiquetas, fechas, repetición, estado y tiempos. Las columnas personalizadas y los recordatorios locales no se trasladan. Los miembros del destino compartido podrán leer la tarea y sus notas.

La nube confirma el alta y el borrado en una sola operación. Si estás sin conexión, la solicitud queda en este dispositivo y la tarea sigue en origen. Cuando vuelva la conexión se reintentará. Si falla por cuota, libera espacio y pulsa **Reintentar**. **Dejar de reintentar** retira la solicitud pendiente y no deshace un traslado ya confirmado.

Si otro dispositivo modifica la tarea mientras está sin conexión, revisa el aviso en el espacio de origen. **Recuperar en origen** hace visibles allí los cambios sin compartirlos con el destino. Los traslados y las exportaciones incluyen solo la versión visible de las notas. Si ya hay una etiqueta del mismo nombre en el destino, se conserva su color.

Para habilitar los traslados en un servidor existente, aplica [la migración de traslados](supabase/migrations/202612160001_task_move.sql) después de la de versiones de dispositivos. Consulta [el orden de actualización](docs/DEVNOTES.md).

### Fechas en la captura rápida

Por defecto, «Tarea noche» se guarda tal cual y sin fecha. Para interpretar fechas, activa **Ajustes → General → Detectar fechas en la captura rápida**. Se aplica también al añadir tarjetas en las columnas del tablero.

| Texto escrito             | Título           | Programación        |
| ------------------------- | ---------------- | ------------------- |
| Comprar pan mañana        | Comprar pan      | Mañana, todo el día |
| Llamar mañana a las 10:00 | Llamar           | Mañana a las 10:00  |
| Revisar facturas          | Revisar facturas | Sin fecha           |

Se usa la primera expresión reconocida en español y se retira del título si queda otro texto. Palabras sueltas como «noche» pueden interpretarse como una hora. Puedes editar o quitar la fecha desde la tarea. Al desactivar la opción se conservan las fechas ya guardadas.

En **Ajustes → General** también puedes ocultar las etiquetas sin perder los filtros y desactivar las confirmaciones emergentes. Los errores y recordatorios siguen visibles.

## Descargar Organify

Abre [GitHub Releases](https://github.com/marcoscr-ue/Organify/releases), elige la versión que quieras instalar y despliega **Assets**. Los archivos disponibles pueden variar según la versión.

| Plataforma | Archivo                | Qué hacer                                                                                                                                                                   |
| ---------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows    | Instalador `.exe`      | Descárgalo, ábrelo y sigue los pasos del instalador.                                                                                                                        |
| Android    | `Organify-android.apk` | Descárgalo en el móvil y ábrelo para instalarlo. Android puede pedirte permiso para instalar apps desde el navegador o el gestor de archivos.                               |
| Web (PWA)  | `Organify-PWA.zip`     | Si quieres alojar la versión web, descomprime el ZIP y publica su contenido en un alojamiento estático con HTTPS. Desde un navegador compatible puedes instalarla como app. |

## Ejecutar y modificar el código

Con [Git](https://git-scm.com/) y [Node.js 24](https://nodejs.org/) instalados, ejecuta estos comandos en una terminal:

```sh
git clone https://github.com/marcoscr-ue/Organify.git
cd Organify
corepack pnpm install
corepack pnpm dev
```

Abre la URL que muestra Vite, normalmente `http://localhost:5173`. Puedes probar la app sin cuenta ni configuración de Supabase. La interfaz está en [apps/web/src](apps/web/src) y el código compartido en [packages](packages). Si quieres partir del código en desarrollo, cambia a la rama `dev` antes de instalar las dependencias.

También puedes bajar una copia desde **Code → Download ZIP** en GitHub. Descomprime el archivo, abre una terminal en esa carpeta y ejecuta los dos comandos de `corepack`.

## Documentación

- [Configurar tu propio Supabase](docs/SUPABASE.md) guía paso a paso para crear un proyecto nuevo, ejecutar el SQL unificado y evitar que `pg_cron` llene la base de datos.
- [Notas de desarrollo](docs/DEVNOTES.md) para preparar el entorno, ejecutar las comprobaciones, configurar Supabase y compilar o publicar cada plataforma.
- [Diseño y arquitectura](docs/PROYECTO.md) para conocer la estructura y las decisiones del proyecto.
- [Versionado y compatibilidad](docs/VERSIONADO.md) para preparar releases y cambios en la sincronización.
- [Diseño de Eventos](docs/EVENTS_0-15.md) para consultar cómo funcionan las series, las excepciones y los recordatorios.
