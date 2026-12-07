import React, { useEffect, useRef, useState } from "react";

/**
 * Renders `children` only once the placeholder comes within `rootMargin` of
 * the viewport (default: 600px before it scrolls into view), so below-the-fold
 * sections don't compete with the top of the page for network, images and
 * main-thread time. Once shown it stays mounted.
 *
 * Give the placeholder a realistic height so the page doesn't jump when the
 * real content replaces it.
 */
const DeferredSection = ({
  children,
  placeholder = null,
  rootMargin = "600px 0px",
  forceVisible = false,
  minHeight = 0,
}) => {
  const ref = useRef(null);
  const [inView, setInView] = useState(
    () => forceVisible || typeof IntersectionObserver === "undefined",
  );
  // Latch: once forced visible, stay mounted even if forceVisible turns off
  // (React's "adjust state during render" pattern, no extra effect pass).
  if (forceVisible && !inView) setInView(true);
  const visible = inView || forceVisible;

  useEffect(() => {
    if (visible) return undefined;
    const el = ref.current;
    if (!el) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, rootMargin]);

  if (visible) return children;

  return (
    <div ref={ref} style={minHeight ? { minHeight } : undefined} aria-hidden="true">
      {placeholder}
    </div>
  );
};

export default DeferredSection;
