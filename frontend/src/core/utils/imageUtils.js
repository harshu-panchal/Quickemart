import { resolveApiBaseUrl } from '../api/resolveApiBaseUrl';

const CLOUDINARY_REGEX = /res\.cloudinary\.com/i;
const CLOUDINARY_UPLOAD_SEGMENT_REGEX = /\/upload\/([^/]+)\//i;

export function resolveImageUrl(url) {
  if (!url || typeof url !== "string") return url;
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  if (CLOUDINARY_REGEX.test(url)) return url;

  // Primary base URL for images (production host where static uploads reside)
  const envApiUrl = import.meta.env.VITE_API_URL || "https://quickemartcom.com/api";
  const productionBase = envApiUrl.replace(/\/+$/, "").replace(/\/api$/, "");
  const imageBase = `${productionBase}/api`; // https://quickemartcom.com/api

  // 1. If URL starts with http://localhost:7000 or http://127.0.0.1:7000, convert it to production imageBase
  if (url.includes("localhost:7000") || url.includes("127.0.0.1:7000")) {
    const uploadsIdx = url.indexOf("uploads/");
    if (uploadsIdx !== -1) {
      const subPath = url.substring(uploadsIdx + "uploads/".length);
      return `${imageBase}/uploads/${subPath}`;
    }
  }

  // 2. If url contains "uploads/" (whether relative or absolute)
  const uploadsIdx = url.indexOf("uploads/");
  if (uploadsIdx !== -1) {
    const subPath = url.substring(uploadsIdx + "uploads/".length);
    return `${imageBase}/uploads/${subPath}`;
  }

  // 3. If relative path (does not start with http:// or https://)
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    const cleanPath = url.startsWith("/") ? url.slice(1) : url;
    return `${imageBase}/uploads/${cleanPath}`;
  }

  return url;
}

// Widths the backend's on-demand resizer (backend/app/middleware/imageResize.js)
// accepts. Keep both lists in sync.
const LOCAL_RESIZE_WIDTHS = [100, 200, 300, 400, 600, 800, 1000, 1200];
const LOCAL_RESIZABLE_PATH_REGEX = /\/uploads\/[^?#]+\.(jpe?g|png|webp)$/i;
const LOCAL_WIDTH_PARAM_REGEX = /([?&])w=\d+(&|#|$)/;

function splitUrl(url) {
  const hashIdx = url.indexOf("#");
  const withoutHash = hashIdx === -1 ? url : url.slice(0, hashIdx);
  const hash = hashIdx === -1 ? "" : url.slice(hashIdx);
  const queryIdx = withoutHash.indexOf("?");
  return {
    path: queryIdx === -1 ? withoutHash : withoutHash.slice(0, queryIdx),
    query: queryIdx === -1 ? "" : withoutHash.slice(queryIdx + 1),
    hash,
  };
}

function isLocalResizableUpload(url) {
  if (!url || typeof url !== "string") return false;
  if (url.startsWith("data:") || url.startsWith("blob:")) return false;
  if (CLOUDINARY_REGEX.test(url)) return false;
  return LOCAL_RESIZABLE_PATH_REGEX.test(splitUrl(url).path);
}

/**
 * Asks our own server for a resized copy of a locally stored upload by
 * appending `?w=<width>`. The original file is untouched; if the server
 * can't resize (or is an older deploy that ignores `w`), it simply returns
 * the original image. Widths above 1200 keep the original (zoom views).
 */
export function withLocalImageWidth(url, width) {
  if (!isLocalResizableUpload(url)) return url;
  const requested = Number(width);
  if (!Number.isFinite(requested) || requested <= 0) return url;
  if (requested > LOCAL_RESIZE_WIDTHS[LOCAL_RESIZE_WIDTHS.length - 1]) return url;

  const { path, query, hash } = splitUrl(url);
  if (/(^|&)w=/.test(query)) return url;

  const snapped = LOCAL_RESIZE_WIDTHS.find((w) => w >= requested);
  const nextQuery = query ? `${query}&w=${snapped}` : `w=${snapped}`;
  return `${path}?${nextQuery}${hash}`;
}

/**
 * Inverse of withLocalImageWidth — returns the original upload URL. Used as a
 * fallback if a resized copy ever fails to load.
 */
export function stripLocalImageWidth(url) {
  if (!url || typeof url !== "string") return url;
  const { path } = splitUrl(url);
  if (!path.includes("/uploads/")) return url;
  if (!LOCAL_WIDTH_PARAM_REGEX.test(url)) return url;
  return url
    .replace(LOCAL_WIDTH_PARAM_REGEX, (_m, lead, tail) => (tail === "&" ? lead : tail))
    .replace(/\?(#|$)/, "$1");
}

function widthFromTransformParams(params) {
  const match = /(?:^|,)w_(\d+)/.exec(String(params || ""));
  return match ? Number(match[1]) : null;
}

/**
 * Appends Cloudinary optimisation transforms to a URL.
 * Locally stored uploads get the equivalent `?w=` resize from our own server
 * (using the `w_` value from params). Other URLs are returned unchanged.
 */
export function applyCloudinaryTransform(url, params = "f_auto,q_auto,w_400,dpr_auto") {
  if (!url) return url;

  const resolved = resolveImageUrl(url);
  if (!CLOUDINARY_REGEX.test(resolved)) {
    return withLocalImageWidth(resolved, widthFromTransformParams(params));
  }
  
  const match = resolved.match(CLOUDINARY_UPLOAD_SEGMENT_REGEX);
  if (!match) return resolved;

  const segmentAfterUpload = match[1] || "";
  const alreadyHasTransforms =
    segmentAfterUpload.includes(",") ||
    /^[a-z]{1,4}_[^/]+$/i.test(segmentAfterUpload);

  if (alreadyHasTransforms) return resolved;

  // Insert transform before the segment after `/upload/` (often `v123...`).
  return resolved.replace(CLOUDINARY_UPLOAD_SEGMENT_REGEX, `/upload/${params}/$1/`);
}

export function isCloudinaryUrl(url) {
  return !!url && CLOUDINARY_REGEX.test(url);
}

export function buildCloudinarySrcSet(
  url,
  entries,
  baseParams = "f_auto,q_auto,c_fill,g_auto",
) {
  if (!isCloudinaryUrl(url) || !Array.isArray(entries) || entries.length === 0)
    return undefined;

  return entries
    .map(({ w, h }) => {
      const params = [
        baseParams,
        typeof w === "number" ? `w_${w}` : null,
        typeof h === "number" ? `h_${h}` : null,
      ]
        .filter(Boolean)
        .join(",");

      const href = applyCloudinaryTransform(url, params) || url;
      const descriptor = typeof w === "number" ? `${w}w` : "";
      return descriptor ? `${href} ${descriptor}` : href;
    })
    .join(", ");
}
