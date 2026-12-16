import type { ComponentProps } from "react";
import { InterfaceIcon } from "./interface-icon";

export function SettingsSwitch<T extends string>({
  label,
  options,
  value,
  change,
  disabled,
}: {
  label: string;
  options: readonly {
    id: T;
    label: string;
    icon: ComponentProps<typeof InterfaceIcon>["name"];
  }[];
  value: T;
  change: (id: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap gap-1 rounded-xl bg-panel p-1"
    >
      {options.map((option) => (
        <button
          type="button"
          key={option.id}
          disabled={disabled}
          className="flex min-h-10 flex-auto items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:text-foreground aria-pressed:bg-paper aria-pressed:text-accent-ink aria-pressed:shadow-sm"
          aria-pressed={option.id === value}
          onClick={() => change(option.id)}
        >
          <InterfaceIcon name={option.icon} />
          {option.label}
        </button>
      ))}
    </div>
  );
}
