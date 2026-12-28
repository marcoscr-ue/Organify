import { msg } from "./i18n";
import { useLayoutEffect, useRef } from "react";
import { InterfaceIcon } from "./interface-icon";

export function Confirmation({
  notice,
  close,
}: {
  notice: { message: string };
  close: () => void;
}) {
  const toast = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The top layer keeps confirmations visible above the task dialog.
    const element = toast.current!;
    element.showPopover?.();
    const timer = window.setTimeout(close, 3200);
    return () => {
      window.clearTimeout(timer);
      element.hidePopover?.();
    };
  }, [notice, close]);
  return (
    <div
      ref={toast}
      popover="manual"
      className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-4 bottom-auto left-auto z-50 m-0 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-paper text-foreground shadow-lg"
    >
      <div className="flex items-center gap-2 py-2 pr-2 pl-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-tint text-accent-ink">
          <InterfaceIcon name="check" />
        </span>
        <p className="text-sm font-medium wrap-anywhere" role="status">
          {notice.message}
        </p>
        <button
          type="button"
          className="nav-link p-1"
          aria-label={msg("Close confirmation")}
          onClick={close}
        >
          <InterfaceIcon name="close" />
        </button>
      </div>
    </div>
  );
}
