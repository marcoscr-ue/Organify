import { useEffect, useRef } from "react";

export function CardDescription({
  text,
  scroll,
}: {
  text: string;
  scroll: boolean;
}) {
  const viewport = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = viewport.current;
    const textElement = content.current;
    if (!scroll || !box || !textElement) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animation: Animation | undefined;
    let visible = false;
    function playback() {
      if (visible && !document.hidden) animation?.play();
      else animation?.pause();
    }
    function measure() {
      animation?.cancel();
      animation = undefined;
      if (reducedMotion.matches) return;
      const distance = textElement!.scrollHeight - box!.clientHeight;
      if (distance <= 1) return;
      const travel = (distance / 12) * 1000;
      const duration = travel + 6000;
      animation = textElement!.animate(
        [
          { transform: "translateY(0)", offset: 0 },
          { transform: "translateY(0)", offset: 3000 / duration },
          {
            transform: `translateY(-${distance}px)`,
            offset: (3000 + travel) / duration,
          },
          { transform: `translateY(-${distance}px)`, offset: 1 },
        ],
        { duration, iterations: Infinity, easing: "linear" },
      );
      playback();
    }
    const resize = new ResizeObserver(measure);
    resize.observe(box);
    resize.observe(textElement);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      playback();
    });
    intersection.observe(box);
    reducedMotion.addEventListener("change", measure);
    document.addEventListener("visibilitychange", playback);
    measure();
    return () => {
      animation?.cancel();
      resize.disconnect();
      intersection.disconnect();
      reducedMotion.removeEventListener("change", measure);
      document.removeEventListener("visibilitychange", playback);
    };
  }, [text, scroll]);
  return (
    <span
      ref={viewport}
      className={`dashboard-card-description ${scroll ? "description-scroll" : ""}`}
      title={text}
    >
      <span ref={content} className="dashboard-description-content">
        {text}
      </span>
    </span>
  );
}
