import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import logger from "../services/logger.js";

/**
 * On-demand image resizing for locally stored uploads.
 *
 *   GET /api/uploads/products/<file>.jpg          -> original (unchanged)
 *   GET /api/uploads/products/<file>.jpg?w=400    -> resized copy (≈ 20–60 KB)
 *
 * Safety rules — the original file is NEVER modified or deleted:
 *  - Resized copies are written to public/uploads/.resized/w<width>/... the
 *    first time they are requested and served from disk afterwards.
 *  - Any failure (sharp missing, corrupt file, unsupported type, disk error,
 *    queue full) calls next(), so express.static serves the original file
 *    exactly as before. A resize problem can only ever cost bandwidth, never
 *    an image.
 *  - Widths are snapped to a fixed list so callers cannot generate unlimited
 *    variants, and paths are confined to the uploads root.
 */

export const ALLOWED_WIDTHS = [100, 200, 300, 400, 600, 800, 1000, 1200];
const RESIZABLE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const OUTPUT_FORMATS = ["webp", "jpeg", "png"];
const CACHE_DIRNAME = ".resized";
const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const MAX_CONCURRENT_RESIZES = Math.max(
  1,
  parseInt(process.env.IMAGE_RESIZE_CONCURRENCY || "2", 10) || 2,
);
// If this many resizes are already waiting, serve the original instead of
// making the visitor wait behind the queue.
const MAX_QUEUED_RESIZES = Math.max(
  1,
  parseInt(process.env.IMAGE_RESIZE_MAX_QUEUE || "60", 10) || 60,
);

const CONTENT_TYPES = {
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
};

let sharpPromise = null;
function loadSharp() {
  if (!sharpPromise) {
    sharpPromise = import("sharp")
      .then((mod) => {
        const sharp = mod.default || mod;
        // We cache results on disk; keep sharp's in-memory cache off so the
        // API process memory stays flat.
        sharp.cache(false);
        return sharp;
      })
      .catch((err) => {
        logger.warn("[imageResize] sharp is not available; serving original images", {
          error: err?.message,
        });
        return null;
      });
  }
  return sharpPromise;
}

export function normalizeWidth(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const snapped = ALLOWED_WIDTHS.find((w) => w >= value);
  return snapped || ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1];
}

function pickOutputFormat(ext, acceptHeader) {
  if (/image\/webp/i.test(String(acceptHeader || ""))) return "webp";
  // Client without WebP support: keep PNG (transparency) or fall back to JPEG.
  return ext === ".png" ? "png" : "jpeg";
}

function buildCachePath(cacheRoot, width, relativePath, format) {
  // Keep the original extension in the name so a.jpg and a.png never collide.
  return path.join(cacheRoot, `w${width}`, `${relativePath}.${format}`);
}

// --- simple concurrency gate -------------------------------------------------
let activeResizes = 0;
const waitQueue = [];

function acquireSlot() {
  if (activeResizes < MAX_CONCURRENT_RESIZES) {
    activeResizes += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitQueue.push(resolve));
}

function releaseSlot() {
  const next = waitQueue.shift();
  if (next) {
    next();
  } else {
    activeResizes -= 1;
  }
}

// --- in-flight dedupe: many visitors asking for the same new image ----------
const inFlight = new Map();

async function isCacheFresh(cachePath, sourceMtimeMs) {
  try {
    const stat = await fs.stat(cachePath);
    return stat.isFile() && stat.size > 0 && stat.mtimeMs >= sourceMtimeMs;
  } catch {
    return false;
  }
}

async function renderVariant(sharp, sourcePath, cachePath, width, format) {
  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  const tmpPath = `${cachePath}.${process.pid}.${crypto.randomUUID()}.tmp`;

  try {
    let pipeline = sharp(sourcePath, { failOn: "none" })
      .rotate() // apply EXIF orientation before metadata is stripped
      .resize({ width, withoutEnlargement: true });

    if (format === "webp") {
      pipeline = pipeline.webp({ quality: 75, effort: 4 });
    } else if (format === "png") {
      pipeline = pipeline.png({ compressionLevel: 9 });
    } else {
      pipeline = pipeline.jpeg({ quality: 78, mozjpeg: true });
    }

    await pipeline.toFile(tmpPath);
    // Windows cannot rename over an existing file; another worker may have
    // produced the same variant meanwhile, which is fine.
    await fs.rm(cachePath, { force: true });
    await fs.rename(tmpPath, cachePath);
  } finally {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
  }
}

function generateOnce(cachePath, task) {
  const existing = inFlight.get(cachePath);
  if (existing) return existing;

  const job = (async () => {
    await acquireSlot();
    try {
      await task();
    } finally {
      releaseSlot();
    }
  })().finally(() => inFlight.delete(cachePath));

  inFlight.set(cachePath, job);
  return job;
}

/**
 * @param {string} uploadsRoot absolute path of the folder express.static serves
 */
export function createImageResizeMiddleware(uploadsRoot) {
  const root = path.resolve(uploadsRoot);
  const cacheRoot = path.join(root, CACHE_DIRNAME);

  return async function imageResize(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") return next();

    const width = normalizeWidth(req.query?.w);
    if (!width) return next();

    try {
      let requestPath;
      try {
        requestPath = decodeURIComponent(req.path || "");
      } catch {
        return next();
      }

      const relativePath = path.normalize(requestPath).replace(/^[\\/]+/, "");
      if (!relativePath || relativePath.split(/[\\/]/).includes("..")) return next();
      if (relativePath.split(/[\\/]/)[0] === CACHE_DIRNAME) return next();

      const sourcePath = path.resolve(root, relativePath);
      if (!sourcePath.startsWith(root + path.sep)) return next();

      const ext = path.extname(sourcePath).toLowerCase();
      if (!RESIZABLE_EXTENSIONS.has(ext)) return next();

      let sourceStat;
      try {
        sourceStat = await fs.stat(sourcePath);
      } catch {
        return next(); // let express.static answer (404 as before)
      }
      if (!sourceStat.isFile()) return next();

      const format = pickOutputFormat(ext, req.headers.accept);
      const cachePath = buildCachePath(cacheRoot, width, relativePath, format);

      if (!(await isCacheFresh(cachePath, sourceStat.mtimeMs))) {
        if (!inFlight.has(cachePath) && waitQueue.length >= MAX_QUEUED_RESIZES) {
          return next();
        }
        const sharp = await loadSharp();
        if (!sharp) return next();
        await generateOnce(cachePath, () =>
          renderVariant(sharp, sourcePath, cachePath, width, format),
        );
      }

      res.setHeader("Vary", "Accept");
      return res.sendFile(
        cachePath,
        {
          maxAge: CACHE_MAX_AGE_MS,
          dotfiles: "allow",
          headers: { "Content-Type": CONTENT_TYPES[format] },
        },
        (err) => {
          if (err && !res.headersSent) next();
        },
      );
    } catch (err) {
      logger.warn("[imageResize] resize failed; serving original", {
        path: req.path,
        width,
        error: err?.message,
      });
      return next();
    }
  };
}

/**
 * Best-effort removal of every resized copy of an upload. Called when the
 * original is deleted so orphaned variants don't pile up. Never throws.
 */
export async function removeResizedVariants(uploadsRoot, relativePath) {
  if (!relativePath) return;
  const root = path.resolve(uploadsRoot);
  const cacheRoot = path.join(root, CACHE_DIRNAME);
  const cleanRelative = path.normalize(relativePath).replace(/^[\\/]+/, "");
  if (!cleanRelative || cleanRelative.split(/[\\/]/).includes("..")) return;

  const targets = [];
  for (const width of ALLOWED_WIDTHS) {
    for (const format of OUTPUT_FORMATS) {
      targets.push(buildCachePath(cacheRoot, width, cleanRelative, format));
    }
  }
  await Promise.all(targets.map((target) => fs.rm(target, { force: true }).catch(() => {})));
}

export default createImageResizeMiddleware;
