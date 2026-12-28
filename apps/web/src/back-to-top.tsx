import { msg } from "./i18n";
import { useEffect, useState } from "react";
import { InterfaceIcon } from "./interface-icon";

export function BackToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > 240);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  if (!visible) return null;
  return (
    <button
      type="button"
      aria-label={msg("Back to top")}
      title={msg("Back to top")}
      className="fixed right-5 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-20 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "instant"
            : "smooth",
        })
      }
    >
      <InterfaceIcon name="up" className="size-5" />
    </button>
  );
}
