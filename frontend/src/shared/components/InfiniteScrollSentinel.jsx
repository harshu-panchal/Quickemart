import { useEffect, useRef } from "react";

/**
 * Invisible marker placed after a list: calls `onVisible` when it comes within
 * `rootMargin` of the viewport, so the next page loads before the user reaches
 * the end. `watchKey` (e.g. the item count) re-arms it after each page, which
 * also keeps loading while a short page leaves the marker on screen.
 */
const InfiniteScrollSentinel = ({ onVisible, disabled = false, watchKey, rootMargin = "800px 0px" }) => {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (disabled || !el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onVisible();
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [disabled, watchKey, rootMargin, onVisible]);

  return <div ref={ref} aria-hidden="true" className="h-px w-full" />;
};

export default InfiniteScrollSentinel;
