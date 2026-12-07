import { stripLocalImageWidth } from "./imageUtils";

/**
 * Safety net for resized images: if an <img> that asked our server for a
 * resized copy (`/uploads/...?w=400`) fails to load for any reason, retry it
 * once with the original upload URL. Installed once, app-wide, so every image
 * in every screen is covered without touching each component.
 *
 * Loop-safe: after the swap the URL has no `w=` param, so a second failure
 * leaves it alone (same behaviour as before resizing existed).
 */
export function installImageFallback() {
  if (typeof window === "undefined" || window.__qmImageFallbackInstalled) return;
  window.__qmImageFallbackInstalled = true;

  window.addEventListener(
    "error",
    (event) => {
      const el = event.target;
      if (!(el instanceof HTMLImageElement)) return;

      const failedSrc = el.currentSrc || el.getAttribute("src") || "";
      const original = stripLocalImageWidth(failedSrc);
      if (!original || original === failedSrc) return;

      if (el.hasAttribute("srcset")) el.removeAttribute("srcset");
      el.src = original;
    },
    true, // image load errors don't bubble; capture phase sees them
  );
}

export default installImageFallback;
