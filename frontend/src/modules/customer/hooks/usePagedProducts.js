import { useCallback, useEffect, useRef, useState } from "react";
import { customerApi } from "../services/customerApi";

const FALLBACK_PRODUCT_IMAGE =
  "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400";

/** Shape a /products item the way the customer product grids expect. */
export function formatListProduct(p) {
  return {
    ...p,
    id: p._id,
    image: p.mainImage || p.image || FALLBACK_PRODUCT_IMAGE,
    price: p.salePrice || p.price,
    originalPrice: p.price,
    weight: p.weight || "1 unit",
    deliveryTime: "10-30 mins",
  };
}

export function extractProductPage(res) {
  const data = res?.data;
  if (!data?.success) return { items: [], total: 0 };
  const result = data.result;
  const items = Array.isArray(data.results)
    ? data.results
    : Array.isArray(result?.items)
      ? result.items
      : Array.isArray(result)
        ? result
        : [];
  const total = Number(result?.total);
  return { items, total: Number.isFinite(total) ? total : items.length };
}

// Loaded pages per query, so going back to a list (or retyping a search)
// shows it instantly instead of a skeleton.
const CACHE_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX_ENTRIES = 30;
const listCache = new Map();

function readCache(key) {
  const entry = listCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > CACHE_TTL_MS) {
    listCache.delete(key);
    return null;
  }
  return entry;
}

function writeCache(key, entry) {
  listCache.delete(key);
  listCache.set(key, { ...entry, savedAt: Date.now() });
  while (listCache.size > CACHE_MAX_ENTRIES) {
    listCache.delete(listCache.keys().next().value);
  }
}

async function requestPage(requestKey, page, pageSize) {
  const res = await customerApi.getProducts({
    ...JSON.parse(requestKey),
    combinedPaging: true,
    limit: pageSize,
    page,
  });
  const { items, total } = extractProductPage(res);
  return { items: items.map(formatListProduct), total };
}

function stateFor(key) {
  const cached = key ? readCache(key) : null;
  if (cached) {
    return { key, items: cached.items, total: cached.total, nextPage: cached.nextPage, status: "ready" };
  }
  return { key, items: [], total: 0, nextPage: 1, status: key ? "loading" : "idle" };
}

/**
 * Loads customer products `pageSize` at a time (backend `combinedPaging`), so
 * a screen shows its first products after one small request instead of
 * downloading the whole catalog. Call `loadMore` (e.g. from
 * InfiniteScrollSentinel) for the next page.
 *
 * @param {object|null} params  /products query params; null disables loading.
 */
export function usePagedProducts(params, { pageSize = 24 } = {}) {
  const key = params ? JSON.stringify(params) : null;
  const [state, setState] = useState(() => stateFor(key));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);

  // New query: switch to its cached pages or an empty loading state right
  // away (adjust-state-during-render, so no stale list flashes).
  const current = state.key === key ? state : stateFor(key);
  if (state.key !== key) setState(current);

  const fetchPage = useCallback(
    (requestKey, page) =>
      requestPage(requestKey, page, pageSize).then(
        ({ items, total }) =>
          setState((prev) => {
            if (prev.key !== requestKey) return prev; // a newer query won
            const seen = new Set(prev.items.map((p) => String(p.id)));
            const merged =
              page === 1 ? items : [...prev.items, ...items.filter((p) => !seen.has(String(p.id)))];
            return { key: requestKey, items: merged, total, nextPage: page + 1, status: "ready" };
          }),
        (error) => {
          console.error("Error loading products:", error);
          setState((prev) =>
            prev.key !== requestKey ? prev : { ...prev, status: prev.items.length ? "ready" : "error" },
          );
        },
      ),
    [pageSize],
  );

  useEffect(() => {
    if (key && !readCache(key)) fetchPage(key, 1);
  }, [key, fetchPage]);

  useEffect(() => {
    if (state.key && state.status === "ready") {
      writeCache(state.key, { items: state.items, total: state.total, nextPage: state.nextPage });
    }
  }, [state]);

  const hasMore = current.status === "ready" && (current.nextPage - 1) * pageSize < current.total;

  const loadMore = useCallback(() => {
    if (!key || !hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    fetchPage(key, current.nextPage).finally(() => {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    });
  }, [key, hasMore, current.nextPage, fetchPage]);

  const retry = useCallback(() => {
    if (!key) return;
    listCache.delete(key);
    setState({ key, items: [], total: 0, nextPage: 1, status: "loading" });
    fetchPage(key, 1);
  }, [key, fetchPage]);

  return {
    items: current.items,
    total: current.total,
    isLoading: current.status === "loading",
    isError: current.status === "error",
    isLoadingMore,
    hasMore,
    loadMore,
    retry,
  };
}

export default usePagedProducts;
