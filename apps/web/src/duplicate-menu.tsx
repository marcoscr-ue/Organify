import { msg } from "./i18n";
import { Dropdown } from "@/components/ui/dropdown";
import { InterfaceIcon } from "./interface-icon";

export function DuplicateMenu({
  name,
  label,
  duplicate,
  disabled = false,
  className = "relative shrink-0",
}: {
  name: string;
  label: string;
  duplicate: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Dropdown className={className}>
      <summary
        className="nav-link disclosure-trigger grid size-9 place-items-center p-0"
        aria-label={msg("Options for {0}", name)}
      >
        <InterfaceIcon name="more" className="size-5" />
      </summary>
      <div className="action-popover p-1">
        <button
          type="button"
          className="nav-link flex w-full items-center gap-2 whitespace-nowrap"
          disabled={disabled}
          onClick={(event) => {
            const details = event.currentTarget.closest("details");
            if (details) {
              details.open = false;
              details.querySelector("summary")?.focus();
            }
            duplicate();
          }}
        >
          <InterfaceIcon name="copy" />
          {label}
        </button>
      </div>
    </Dropdown>
  );
}
