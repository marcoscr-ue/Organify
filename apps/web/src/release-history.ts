const introduced = (text: string) => ({ text, kind: "new" as const });
const updated = (text: string) => ({ text, kind: "updated" as const });
const improved = (text: string) => ({ text, kind: "improved" as const });

export type Release = {
  version: string;
  date: string;
  label?: string;
  windowsOnly?: boolean;
  changes: Array<
    ReturnType<typeof introduced | typeof updated | typeof improved> & {
      windowsOnly?: boolean;
    }
  >;
};

export const releases: Release[] = [
  {
    version: "0.25.0",
    date: "2026-12-28",
    changes: [
      introduced(
        "Choose English or download Spanish from the globe in the toolbar. Installed languages work offline.",
      ),
    ],
  },
  {
    version: "0.24.0",
    date: "2026-12-28",
    changes: [
      introduced(
        "Limpieza de tareas por lotes (regex): en Comandos o desde el botón Marcadas (N) al marcar tareas, puedes añadir, reemplazar o desmarcar tareas cuyo título coincida con una expresión regular.",
      ),
      introduced(
        "Las tareas marcadas admiten acciones por lotes: asignar o quitar proyecto, mover la fecha (sumando o restando minutos, horas, días, semanas o meses, fijando una fecha o quitándola), cambiar el estado (pendiente, en curso o hecha), añadir o quitar etiquetas del tablero y borrarlas con confirmación.",
      ),
    ],
  },
  {
    version: "0.23.2",
    date: "2026-12-23",
    changes: [
      introduced(
        "Del 15 de diciembre al 13 de enero, Organify se viste de Navidad con luces en el logo, un copo en Hoy y un paisaje nevado en la cabecera. La primera vez que entres cada temporada verás una felicitación.",
      ),
      introduced(
        "En Ajustes → General, debajo de Decoración de Navidad, marca Reducir movimiento para mantener fijas las luces y el paisaje. También puedes desactivar toda la decoración.",
      ),
      updated(
        "En la vista previa, pulsa el círculo junto al título para completar o reabrir una tarea. Al completarla, el título se tacha y la marca se vuelve verde.",
      ),
      introduced(
        "En Comandos → Borrar tareas hechas puedes eliminar las tareas completadas de todo el espacio activo, incluidas las ocultas por filtros. Verás el total antes de confirmar.",
      ),
      introduced(
        "Android y la web muestran las novedades al abrir Organify después de actualizar. En Ajustes → General puedes activar o desactivar las notas de lanzamiento automáticas en este dispositivo.",
      ),
    ],
  },
  {
    version: "0.23.1",
    date: "2026-12-22",
    changes: [
      introduced(
        "Desde Personalizar puedes ordenar los módulos del panel de Inicio arrastrándolos o con las flechas. Activa Rutinas pendientes para marcar los pasos de tus rutinas diarias y semanales desde el panel.",
      ),
      updated(
        "En Reordenar proyectos puedes elegir cuántos aparecen por espacio y ocultarlos con el icono del ojo. En Todos los espacios también puedes ordenar, ocultar y contraer espacios en la barra lateral.",
      ),
      improved(
        "Desde el panel personal de Inicio puedes abrir y editar tareas y eventos. Tareas para hoy y En curso muestran todas las pendientes, y la agenda incluye todos los eventos de los próximos 14 días.",
      ),
      introduced(
        "Pulsa G para guardar tareas, rutinas y eventos. Mientras escribes, usa Ctrl + G o ⌘ + G. Puedes cambiar la letra en Ajustes → Atajos de teclado.",
      ),
      updated(
        "Hoy tiene un acceso propio en la barra lateral. Reúne los eventos del día, las rutinas pendientes y las tareas de hoy, incluidas las recurrentes.",
      ),
      improved(
        "Inicio conserva la selección de Todos los espacios. La agenda del panel personal muestra el título que hayas dado a cada repetición de un evento.",
      ),
      improved(
        "El calendario da prioridad a la hora de inicio. En Todos los espacios se ocultan por defecto los nombres de los espacios. Puedes volver a mostrarlos en Ajustes → General.",
      ),
      improved(
        "Usa tus atajos de tareas en la vista previa. Si abres el editor al crear una tarea, Guardar o Cancelar lo cierra y puedes usar el siguiente atajo de inmediato.",
      ),
    ],
  },
  {
    version: "0.23.0",
    date: "2026-12-16",
    changes: [
      introduced(
        "Elige Todos los espacios para ver tus tareas y eventos juntos en la lista, el tablero y el calendario. Cada tarea indica su espacio y puedes elegir dónde crearla.",
      ),
      introduced(
        "Completa o reabre tareas desde la vista previa. Mover a otro espacio conserva las notas visibles y las etiquetas. La nube confirma el alta y el borrado juntos. Requiere la migración de traslados de Supabase.",
      ),
      updated(
        "La captura rápida conserva el título completo por defecto. Activa Detectar fechas en Ajustes → General para programar tareas con expresiones como «mañana a las 10:00».",
      ),
      improved(
        "En Ajustes → General puedes ocultar las etiquetas de las tareas y desactivar las confirmaciones que aparecen arriba a la derecha.",
      ),
      improved(
        "Importar y exportar separa ambas acciones y permite elegir el espacio de origen. Nube y sincronización agrupa el resumen, las cuotas, el historial y los dispositivos.",
      ),
      introduced(
        "Consulta la versión de Organify en cada dispositivo. La purga de proyectos borrados espera a que todos los dispositivos vinculados confirmen una versión compatible. El plazo inicial es de siete días.",
      ),
      introduced(
        "En Nube y sincronización puedes analizar el historial cifrado, liberar espacio en tu cuota y programar la compactación semanal de Personal y tus espacios propios. Requiere la migración de compactación de Supabase.",
      ),
    ],
  },
  {
    version: "0.22.0",
    date: "2026-12-13",
    changes: [
      introduced(
        "Abre Nube y sincronización desde Ajustes o encima de la versión en la barra lateral. Consulta el historial cifrado de cada espacio, los cambios pendientes y la última sincronización de esta sesión.",
      ),
      improved(
        "Consulta cuánto te queda de tu cuota en la barra lateral. Si administras el proyecto, usa la flecha para alternar entre Mi cuenta y Nube global. También puedes elegir el resumen desde Ajustes.",
      ),
      introduced(
        "Los administradores pueden consultar el uso global y definir cuotas para el proyecto, cada cuenta y cada espacio. Los propietarios pueden gestionar sus espacios dentro de la cuota de su cuenta. Aplica las migraciones de nube de Supabase, incluida la corrección de guardado.",
      ),
      introduced(
        "El límite de espacio de la nube es de 500 MB por defecto y siempre se aplica a las subidas. Para cuentas y espacios puedes elegir entre avisos y límites reales. Los cambios que superen un límite real se guardan en el dispositivo y las descargas continúan.",
      ),
      improved(
        "En Inicio encontrarás una guía para conectar tu propio proyecto de Supabase y compartir espacios. Puedes descartar la tarjeta y seguir trabajando en local.",
      ),
    ],
  },
  {
    version: "0.21.0",
    date: "2026-12-12",
    changes: [
      introduced(
        "Crea columnas en el tablero del espacio y en cada proyecto. Elige nombre, color, icono, orden y límite de tareas. Vincula cada columna a Pendiente, En curso o Hecha para mantener el estado al día en todas las vistas.",
      ),
      introduced(
        "Asigna etiquetas de colores desde la tarjeta o el editor de tareas. Combina varias etiquetas al filtrar en Tareas, Tablero y Calendario.",
      ),
      introduced(
        "Pulsa T sobre una tarea en Tareas, Tablero o Calendario para buscar, crear y asignar etiquetas. Cambia la tecla en Ajustes → Atajos de teclado.",
      ),
      improved(
        "En Inicio, el número de proyectos aparece junto al título en móvil. Preferencias y Añadir proyecto comparten la fila siguiente.",
      ),
      updated(
        "Añade tareas directamente a cada columna. Haz clic en una tarjeta para abrirla o arrástrala desde cualquier parte para moverla. También puedes reordenar y plegar columnas o archivar las personalizadas sin perder sus tareas.",
      ),
      updated(
        "En Tablero → Vista, elige tarjetas compactas, normales o detalladas. Las detalladas muestran una vista previa de la descripción y el tiempo empleado.",
      ),
      improved(
        "En móvil, elige entre columnas desplegables o una columna por pantalla con deslizamiento lateral. Para mover una tarea, mantén pulsada la tarjeta y arrástrala o usa «Mover a» en su menú.",
      ),
      updated(
        "Los archivos de Organify conservan las columnas personalizadas y las etiquetas al exportar e importar tareas.",
      ),
      improved(
        "Organify envía menos datos al sincronizar tareas nuevas y recuerda en cada dispositivo cómo prefieres ver el tablero.",
      ),
    ],
  },
  {
    version: "0.20.0",
    date: "2026-12-07",
    changes: [
      introduced(
        "Exporta en JSON un espacio, un proyecto o una selección de tareas, rutinas y eventos desde Ajustes → Importar y exportar.",
      ),
      introduced(
        "Revisa un archivo de Organify e importa copias en un espacio. Conserva los vínculos a proyectos, las notas en bloques, la checklist de las rutinas y las excepciones de los eventos.",
      ),
      updated(
        "Activa Abrir el editor al crear en Ajustes → General para editar directamente las tareas, rutinas y eventos nuevos.",
      ),
    ],
  },
  {
    version: "0.19.0",
    date: "2026-12-02",
    changes: [
      introduced(
        "Abre y cierra la barra lateral con S. Puedes cambiar la tecla en Ajustes → Atajos de teclado.",
      ),
      introduced(
        "Activa el botón circular Volver arriba desde Ajustes → General.",
      ),
      introduced(
        "Borra proyectos con todas sus tareas, rutinas y eventos desde sus menús, con confirmación.",
      ),
      introduced(
        "Marca tareas con M bajo el cursor o desde su menú. La etiqueta Marcada aparece junto al estado. Usa Borrar tareas marcadas desde la paleta de comandos, también con filtros activos.",
      ),
      introduced(
        "Duplica tareas con sus notas y propiedades, rutinas con una checklist nueva y eventos desde sus menús o con D. Borrar pasa a C; todos los atajos incluyen eventos.",
      ),
      introduced(
        "Ordena las tareas por fecha, nombre o estado en sentido ascendente o descendente, junto a Filtrar.",
      ),
      improved(
        "Las notas esperan a Guardar y Cancelar descarta el borrador. El guardado al vuelo de notas puede activarse en Ajustes.",
      ),
      improved(
        "La captura rápida mantiene el foco y queda lista para añadir otra tarea sin abrir el editor.",
      ),
      improved(
        "El índice de versiones sigue la lectura sin abrir grupos colapsados: mantiene visible la cabecera del grupo cuando corresponde.",
      ),
    ],
  },
  {
    version: "0.18.0",
    date: "2026-12-01",
    changes: [
      introduced(
        "Muestra el total de tareas y las pendientes en una línea propia al pie de las tarjetas de proyectos, también cuando tienen descripción.",
      ),
      introduced(
        "Reordena los proyectos desde el botón junto al + del sidebar: arrastra o usa las flechas y guarda el orden de este espacio para la barra lateral e Inicio.",
      ),
      improved(
        "Las tarjetas reúnen sus acciones en un menú junto al título. Ajusta el encuadre y el zoom de las portadas sin subir imágenes.",
      ),
      introduced(
        "Configura el desplazamiento de descripciones, las portadas sin etiquetas y cuántos proyectos mostrar primero en la barra lateral.",
      ),
      introduced(
        "Personaliza las portadas de tus espacios de trabajo y proyectos con una URL de imagen o elige entre cinco imágenes preestablecidas.",
      ),
      introduced(
        "Edita la descripción de tus espacios de trabajo y proyectos desde Personalizar. Las imágenes y descripciones se sincronizan entre dispositivos y miembros del espacio.",
      ),
    ],
  },
  {
    version: "0.17.1",
    date: "2026-11-30",
    changes: [
      improved(
        "Busca por título junto a los filtros y aprovecha mejor el espacio en móvil sin el icono central de la cabecera.",
      ),
      improved(
        "Los eventos sin color personalizado heredan el color de su proyecto en el calendario.",
      ),
      improved(
        "En curso incluye también las tareas marcadas con ese estado, aunque no tengan fecha ni duración.",
      ),
      updated(
        "Tablero y Calendario tienen secciones propias en el espacio de trabajo y en cada proyecto. Tareas se centra en la lista.",
      ),
      updated(
        "El sidebar identifica el contenido general como Espacio de trabajo, incluyendo todos los proyectos y los elementos sin proyecto.",
      ),
      improved(
        "Elige Tablero o Calendario como vista de entrada al espacio y conserva la sección al cambiar de proyecto o espacio.",
      ),
    ],
  },
  {
    version: "0.17.0",
    date: "2026-11-27",
    changes: [
      introduced(
        "Explora tus espacios de trabajo y los proyectos del espacio activo desde la nueva pantalla de Inicio.",
      ),
      introduced(
        "Personaliza tu panel con tareas de hoy, tareas en curso, agenda y calendario.",
      ),
      introduced(
        "Cambia de espacio desde Inicio y elige en Ajustes la vista al entrar a un espacio y la presentación predeterminada de tareas.",
      ),
      improved(
        "Las tareas sin duración cerca de medianoche permanecen en su día dentro del calendario.",
      ),
      updated(
        "Se han realizado cambios en la interfaz para mejorar la experiencia del usuario.",
      ),
      updated(
        "La aplicación arranca siempre en Inicio. Vuelve a esta pantalla pulsando el logo de Organify.",
      ),
      improved(
        "Accede a Preferencias y a las acciones para añadir espacios y proyectos desde las cabeceras de Inicio.",
      ),
    ],
  },
  {
    version: "0.16.1",
    date: "2026-11-25",
    changes: [
      improved(
        "Comparte rutinas, sus checklists y eventos dentro de un espacio de trabajo.",
      ),
      updated(
        "Vincula rutinas y eventos a un proyecto y consúltalos desde sus vistas.",
      ),
    ],
  },
  {
    version: "0.16.0",
    date: "2026-11-25",
    changes: [
      introduced(
        "Crea espacios de trabajo compartidos e invita a otra cuenta para colaborar en proyectos y tareas con sincronización cifrada.",
      ),
      updated(
        "Tus proyectos, tareas, rutinas y eventos actuales están en el espacio Personal.",
      ),
    ],
  },
  {
    version: "0.15.4",
    date: "2026-11-25",
    changes: [
      introduced(
        "Añade recordatorios a eventos únicos y repetibles. Los avisos se ajustan al mover o cancelar una ocurrencia.",
      ),
    ],
  },
  {
    version: "0.15.3",
    date: "2026-11-25",
    changes: [
      improved(
        "Edita o borra una serie completa desde «Todos los eventos», incluidos sus tramos.",
      ),
    ],
  },
  {
    version: "0.15.2",
    date: "2026-11-25",
    changes: [
      improved(
        "Edita o borra un evento repetible y los siguientes. Revisa qué tramos y excepciones se retirarán al cambiar la programación.",
      ),
    ],
  },
  {
    version: "0.15.1",
    date: "2026-11-25",
    changes: [
      improved(
        "Edita, mueve o cancela una sola ocurrencia de un evento repetible.",
      ),
    ],
  },
  {
    version: "0.15.0",
    date: "2026-11-25",
    changes: [
      introduced(
        "Organiza citas y compromisos en la agenda Eventos y consúltalos junto a tus tareas en el calendario.",
      ),
      introduced(
        "Crea eventos únicos, de día completo y series con repetición diaria, semanal o mensual.",
      ),
    ],
  },
  {
    version: "0.14.0",
    date: "2026-11-24",
    changes: [
      introduced(
        "Instala Organify como aplicación web progresiva (PWA) y accede a ella desde el móvil.",
      ),
      introduced(
        "Elige la vista inicial y oculta los iconos de las tareas completadas y vencidas.",
      ),
      introduced("Ahora puedes aumentar el tamaño de la letra desde Ajustes."),
      {
        ...introduced(
          "Inicia Organify con la ventana maximizada, abre tareas directamente en ventanas independientes y prueba las actualizaciones experimentales desde Avanzado.",
        ),
        windowsOnly: true,
      },
      updated(
        "El modo de instalación móvil por APK será descontinuado a partir de esta versión. Instala Organify como PWA desde el navegador en Ajustes.",
      ),
    ],
  },
  {
    version: "0.13.0",
    date: "2026-11-22",
    changes: [
      introduced(
        "Añade una duración estimada y registra manualmente el tiempo empleado en cada tarea.",
      ),
      introduced(
        "En curso muestra las tareas pendientes cuyo horario previsto está activo.",
      ),
    ],
  },
  {
    version: "0.12.0",
    date: "2026-11-22",
    changes: [
      introduced(
        "En Web y Windows, usa E, R y D sobre tareas y rutinas, y N para crear en la pestaña activa. Personaliza las teclas desde Ajustes.",
      ),
      introduced(
        "En móvil, activa el gesto de deslizar hacia la derecha para borrar tareas desde la lista.",
      ),
      improved("Ajustes organiza las opciones en un menú lateral."),
    ],
  },
  {
    version: "0.11.0",
    date: "2026-11-22",
    changes: [
      improved("El campo de búsqueda por título de las tareas es más ancho."),
      improved(
        "En móvil, abre Tareas, Rutinas y Proyectos desde el menú lateral del encabezado.",
      ),
      {
        ...updated(
          "Minimiza Organify a la bandeja del sistema y vuelve a abrirlo desde su icono.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-11-21",
    changes: [
      introduced("Se ha publicado la primera iteración de las rutinas."),
      updated(
        "Crea rutinas diarias o semanales con checklist, historial y racha.",
      ),
      updated(
        "Marca pasos desde Hoy y sincroniza el progreso entre dispositivos.",
      ),
      improved(
        "El espacio de trabajo agrupa las vistas de Tareas y da acceso directo a Rutinas.",
      ),
    ],
  },
  {
    version: "0.9.0",
    date: "2026-11-20",
    changes: [
      updated("Elige el modo claro u oscuro en Ajustes o desde Comandos."),
      updated("Borra todas las tareas desde Comandos con una confirmación."),
      improved("Las confirmaciones de borrado usan el estilo de Organify."),
      {
        ...updated(
          "Expande o contrae el Tablero y el Calendario en sus ventanas independientes.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-11-20",
    changes: [
      updated("Cambia entre Día, Semana, Mes y Agenda en el calendario."),
      improved(
        "Restaura el título o limpia los campos opcionales desde Editar tarea.",
      ),
      {
        ...updated(
          "Abre tareas, el Tablero y el Calendario en ventanas independientes.",
        ),
        windowsOnly: true,
      },
      {
        ...updated(
          "Elige en Ajustes si cerrar minimiza Organify para recibir recordatorios o sale por completo.",
        ),
        windowsOnly: true,
      },
      {
        ...improved(
          "La barra superior usa controles de ventana con el aspecto habitual de Windows.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.7.1",
    date: "2026-11-20",
    label: "0.7.1-Windows",
    windowsOnly: true,
    changes: [
      improved(
        "Los controles de ventana funcionan en la barra superior de Windows.",
      ),
    ],
  },
  {
    version: "0.7.0",
    date: "2026-11-20",
    changes: [
      updated("Mantén la sesión iniciada en este dispositivo desde Cuenta."),
      updated("Recuerda el desbloqueo del cifrado en un perfil de confianza."),
      improved(
        "Consulta el estado de la sincronización en el icono de Cuenta.",
      ),
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-19",
    changes: [
      updated(
        "Nueva interfaz con navegación lateral, colores violeta y una tarjeta con el progreso de hoy.",
      ),
      improved(
        "El espacio de trabajo reúne Hoy, Todas, Próximas y Sin fecha. El historial agrupa las versiones por mes.",
      ),
      updated(
        "Abre las tareas en una vista previa y accede a la edición desde el detalle o el menú de la lista.",
      ),
      updated(
        "El cliente de Windows muestra las notas de lanzamiento al arrancar tras una actualización automática.",
      ),
      updated(
        "El recordatorio del dispositivo se programa al guardar la tarea.",
      ),
    ],
  },
  {
    version: "0.5.1",
    date: "2026-11-19",
    changes: [
      updated(
        "Configura Supabase desde Cuenta si la instalación no trae un proyecto configurado.",
      ),
      improved(
        "El inicio de sesión usa las cabeceras estándar de Supabase. Los mensajes distinguen errores de red, cuenta y configuración del servidor.",
      ),
    ],
  },
  {
    version: "0.5.0",
    date: "2026-11-16",
    changes: [
      updated(
        "Las tareas vencidas muestran una alarma roja y las hechas, un check verde.",
      ),
      updated(
        "Renombra y cambia el color de un proyecto desde su menú en la barra lateral.",
      ),
      updated("Las tareas heredan el color de su proyecto."),
      improved("Más espacio entre las secciones de la barra lateral."),
    ],
  },
  {
    version: "0.4.1",
    date: "2026-11-16",
    changes: [
      updated(
        "Las compilaciones de Windows con actualizador buscan nuevas versiones al arrancar.",
      ),
      updated("La sincronización comprueba la compatibilidad con el servidor."),
    ],
  },
  {
    version: "0.3.0",
    date: "2026-11-16",
    changes: [
      updated("Nuevo logotipo en la barra lateral e icono de la aplicación."),
      improved(
        "La nota enriquecida muestra los controles de formato como iconos.",
      ),
      updated(
        "Separadores en el historial y una X centrada en los botones de cierre.",
      ),
      improved(
        "La captura rápida identifica con más claridad el texto de ejemplo.",
      ),
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-15",
    changes: [
      updated("Abre el detalle de las tareas en una ventana centrada."),
      updated("Consulta el correo asociado a la sincronización desde Cuenta."),
      updated("El historial muestra la fecha de cada versión."),
      improved("La barra lateral agrupa las vistas iniciales bajo Tareas."),
    ],
  },
  {
    version: "0.1.0",
    date: "2026-11-15",
    changes: [
      updated(
        "Consulta el historial de actualizaciones desde la versión en la barra lateral.",
      ),
      updated(
        "Conecta o desconecta la sincronización desde el icono de cuenta.",
      ),
      updated("Accede a la sección de ajustes desde la cabecera."),
    ],
  },
] as const;

export function releaseNotes(version: string, platform = "all") {
  const release =
    releases.find((entry) => entry.version === version) ??
    (version.includes("-")
      ? releases.find((entry) => entry.version === version.split("-")[0])
      : undefined);
  if (!release)
    throw new Error(
      `Faltan las notas de la versión ${version} en release-history.ts.`,
    );
  const includeWindows = ["all", "windows", "pwa-windows"].includes(platform);
  const changes = release.changes.filter(
    (change) => includeWindows || !(release.windowsOnly || change.windowsOnly),
  );
  if (!changes.length)
    throw new Error(
      `No hay cambios para ${platform} en la versión ${version}.`,
    );
  return changes.map(({ text }) => `- ${text}`).join("\n") + "\n";
}
