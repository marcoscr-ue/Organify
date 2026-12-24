import { useState } from "react";
import { OrderDialog, OrderList } from "./order-dialog";
import { orderById, toggleId, type ProjectGroup } from "./sidebar-projects";
import type { ViewPreferences } from "./view-preferences";

export function ProjectOrderDialog({
  groups,
  combined,
  account,
  preferences,
  close,
}: {
  groups: ProjectGroup[];
  combined: boolean;
  account: string;
  preferences: ViewPreferences;
  close: () => void;
}) {
  const [limit, setLimit] = useState(String(preferences.sidebarProjectLimit));
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  const [hidden, setHidden] = useState<Record<string, string[]>>({});
  const [spaceOrder, setSpaceOrder] = useState<string[]>();
  const [hiddenSpaces, setHiddenSpaces] = useState(
    preferences.hiddenSidebarSpaces[account] ?? [],
  );
  function projectList(group: ProjectGroup) {
    if (!group.projects.length)
      return (
        <p className="p-2 text-sm text-muted">
          No hay proyectos en este espacio.
        </p>
      );
    const ids =
      hidden[group.id] ?? preferences.hiddenSidebarProjects[group.id] ?? [];
    return (
      <OrderList
        label={`Proyectos de ${group.name}`}
        entries={orderById(group.projects, orders[group.id] ?? [])}
        hidden={ids}
        toggle={(id) => setHidden({ ...hidden, [group.id]: toggleId(ids, id) })}
        reorder={(order) => setOrders({ ...orders, [group.id]: order })}
      />
    );
  }

  return (
    <OrderDialog
      title="Reordenar proyectos"
      description={
        (combined
          ? "Despliega cada espacio para organizar sus proyectos. "
          : "") +
        "Arrastra o usa las flechas para ordenar. El orden de los proyectos se refleja en Inicio. El ojo solo cambia la visibilidad en la barra lateral."
      }
      close={close}
      save={() => {
        preferences.save({
          sidebarProjectLimit: Number(limit),
          projectOrder: { ...preferences.projectOrder, ...orders },
          hiddenSidebarProjects: {
            ...preferences.hiddenSidebarProjects,
            ...hidden,
          },
          ...(combined && {
            hiddenSidebarSpaces: {
              ...preferences.hiddenSidebarSpaces,
              [account]: hiddenSpaces,
            },
          }),
          ...(spaceOrder && {
            sidebarSpaceOrder: {
              ...preferences.sidebarSpaceOrder,
              [account]: spaceOrder,
            },
          }),
        });
      }}
    >
      <label className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-panel px-3 py-2 text-sm">
        <span>
          Proyectos visibles por espacio
          <span className="mt-1 block text-xs text-muted">
            Usa 0 para mostrar todos los que no hayas ocultado.
          </span>
        </span>
        <input
          type="number"
          min={0}
          max={50}
          step={1}
          required
          className="field w-20 shrink-0"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
        />
      </label>
      <div className="max-h-[48dvh] min-w-0 overflow-y-auto p-1">
        {combined ? (
          <OrderList
            label="Orden de los espacios"
            entries={orderById(groups, spaceOrder ?? []).map((group) => ({
              id: group.id,
              name: group.name,
              projects: projectList(group),
            }))}
            hidden={hiddenSpaces}
            toggle={(id) => setHiddenSpaces(toggleId(hiddenSpaces, id))}
            reorder={setSpaceOrder}
          />
        ) : (
          groups[0] && projectList(groups[0])
        )}
      </div>
    </OrderDialog>
  );
}
