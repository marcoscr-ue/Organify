import { msg } from "./i18n";
import type { MouseEvent } from "react";
import { Dropdown } from "@/components/ui/dropdown";
import { InterfaceIcon } from "./interface-icon";

export function CardMenu({
  name,
  customize,
  disabled,
  select,
  selected,
  remove,
}: {
  name: string;
  customize: () => void;
  disabled?: boolean;
  select?: () => void;
  selected?: boolean;
  remove?: () => void;
}) {
  function choose(event: MouseEvent<HTMLButtonElement>, action: () => void) {
    const details = event.currentTarget.closest("details");
    if (details) {
      details.open = false;
      details.querySelector("summary")?.focus();
    }
    action();
  }
  return (
    <Dropdown className="dashboard-card-menu">
      <summary
        className="nav-link grid size-8 cursor-pointer place-items-center p-0"
        aria-label={msg("Options for {0}", name)}
      >
        <InterfaceIcon
          name="more"
          className="size-5 text-foreground [stroke-width:2.8]"
        />
      </summary>
      <div className="dashboard-card-menu-popover">
        <button
          type="button"
          className="nav-link flex w-full items-center gap-2 text-sm"
          disabled={disabled}
          onClick={(event) => choose(event, customize)}
        >
          <InterfaceIcon name="brush" />
          {msg("Customize")}
        </button>
        {select && (
          <button
            type="button"
            className="nav-link flex w-full items-center gap-2 text-sm"
            disabled={selected}
            onClick={(event) => choose(event, select)}
          >
            <InterfaceIcon name="check" />
            {selected ? msg("Active workspace") : msg("Set as active")}
          </button>
        )}
        {remove && (
          <button
            type="button"
            className="nav-link flex w-full items-center gap-2 text-sm text-danger"
            onClick={(event) => choose(event, remove)}
          >
            <InterfaceIcon name="trash" />
            {msg("Delete project")}
          </button>
        )}
      </div>
    </Dropdown>
  );
}
