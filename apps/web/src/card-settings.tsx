import type { ViewPreferences } from "./view-preferences";

export function CardSettings({
  preferences,
}: {
  preferences: ViewPreferences;
}) {
  return (
    <fieldset className="grid min-w-0 gap-4 border-t border-line pt-4">
      <legend className="pt-4 font-medium">Tarjetas de Inicio</legend>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.showProjectTaskCounts}
          onChange={(event) =>
            preferences.save({ showProjectTaskCounts: event.target.checked })
          }
        />
        <span>
          Mostrar tareas y pendientes en las tarjetas de proyectos
          <span className="mt-1 block text-xs text-muted">
            Añade una línea al pie de cada tarjeta, también cuando el proyecto
            tiene descripción.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.autoScrollDescriptions}
          onChange={(event) =>
            preferences.save({ autoScrollDescriptions: event.target.checked })
          }
        />
        <span>
          Desplazar automáticamente las descripciones largas
          <span className="mt-1 block text-xs text-muted">
            El texto baja lentamente, espera tres segundos al final y vuelve a
            empezar. Respeta la preferencia del dispositivo de reducir
            movimiento.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-primary"
          checked={preferences.cleanWorkspaceCovers}
          onChange={(event) =>
            preferences.save({ cleanWorkspaceCovers: event.target.checked })
          }
        />
        <span>
          Ocultar etiquetas de las portadas de espacios
          <span className="mt-1 block text-xs text-muted">
            Oculta «Solo para ti», la propiedad y el texto «Activo». Conserva el
            check morado del espacio activo; los demás aparecen al pasar el
            ratón o al usar el teclado. También puedes activar un espacio desde
            su menú.
          </span>
        </span>
      </label>
    </fieldset>
  );
}
