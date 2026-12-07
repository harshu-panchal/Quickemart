import { stripLocalImageWidth } from "./imageUtils";

// Original image URLs that failed to load in this visit (e.g. a file missing
// on the server). Other cards showing the same image skip straight to their
// placeholder instead of requesting it again.
const brokenImages = new Set();

/** True if this image (any resized variant of it) already failed to load. */
export function isKnownBrokenImage(url) {
  if (!url || typeof url !== "string") return false;
  return brokenImages.has(stripLocalImageWidth(url));
}

/**
 * Safety net for resized images: if an <img> that asked our server for a
 * resized copy (`/uploads/...?w=400`) fails to load for any reason, retry it
 * once with the original upload URL. Installed once, app-wide, so every image
 * in every screen is covered without touching each component.
 *
 * Loop-safe: after the swap the URL has no `w=` param, so a second failure
 * leaves it alone (same behaviour as before resizing existed) and is
 * remembered in `brokenImages`.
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
      if (!original) return;
      if (original === failedSrc || brokenImages.has(original)) {
        // The original itself failed (or already did earlier): give up.
        brokenImages.add(original);
        return;
      }

      if (el.hasAttribute("srcset")) el.removeAttribute("srcset");
      el.src = original;
    },
    true, // image load errors don't bubble; capture phase sees them
  );
}

export default installImageFallback;
