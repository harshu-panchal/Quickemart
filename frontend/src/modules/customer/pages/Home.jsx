import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from "react";
import { useNavigate } from "react-router-dom";
import { useInViewAnimation } from "@/core/hooks/useInViewAnimation";
import { Sparkles, Heart, Snowflake, ChevronLeft, ChevronRight } from "lucide-react";

// MUI Icons (shared with admin & icon selector)
import HomeIcon from "@mui/icons-material/Home";
import DevicesIcon from "@mui/icons-material/Devices";
import LocalGroceryStoreIcon from "@mui/icons-material/LocalGroceryStore";
import KitchenIcon from "@mui/icons-material/Kitchen";
import ChildCareIcon from "@mui/icons-material/ChildCare";
import PetsIcon from "@mui/icons-material/Pets";
import SportsSoccerIcon from "@mui/icons-material/SportsSoccer";
import CardGiftcardIcon from "@mui/icons-material/CardGiftcard";
import VerifiedIcon from "@mui/icons-material/Verified";

import { motion, useScroll, useTransform } from "framer-motion";
import { isMobileOrWebView } from "@/core/utils/deviceUtils";
import { customerApi } from "../services/customerApi";
import { toast } from "sonner";
import ProductCard from "../components/shared/ProductCard";
import MainLocationHeader from "../components/shared/MainLocationHeader";
import { useProductDetail } from "../context/ProductDetailContext";
import { cn } from "@/lib/utils";
import CardBanner from "@/assets/CardBanner.jpg";
import DeferredSection from "@shared/components/DeferredSection";
import ExperienceBannerCarousel from "../components/experience/ExperienceBannerCarousel";
import { useLocation } from "../context/LocationContext";
import { useSettings } from "@core/context/SettingsContext";
import Lottie from "@shared/components/LazyLottie";
import { applyCloudinaryTransform } from "@/core/utils/imageUtils";
import { getJSON, setJSON, remove as removeStorage, STORAGE_KEYS } from "@core/utils/storage";

import {
  MARQUEE_MESSAGES,
  ICON_COMPONENTS,
} from "../constants/homeConstants";
import PromoMarquee from "../components/home/PromoMarquee";
import QuickCategorySlider from "../components/home/QuickCategorySlider";
import LowestPriceSection from "../components/home/LowestPriceSection";
import OfferSections from "../components/home/OfferSections";
import { HomeLandingSkeleton, ProductGridSkeleton } from "../components/skeletons";

// Bottom of the page (admin-configured experience sections): its code is
// downloaded in the background once the page is idle, and it renders only
// when the user scrolls near it.
const loadSectionRenderer = () => import("../components/experience/SectionRenderer");
const SectionRenderer = lazy(loadSectionRenderer);

const BottomSectionsPlaceholder = () => (
  <div className="space-y-4" aria-hidden="true">
    <div className="h-5 w-44 rounded-lg ds-skeleton" />
    <ProductGridSkeleton count={6} compact={true} />
  </div>
);

const DEFAULT_CATEGORY_THEME = {
  gradient: "linear-gradient(to bottom, var(--primary), var(--brand-400))",
  shadow: "shadow-brand-500/20",
  accent: "text-[#1A1A1A]",
};

const CATEGORY_METADATA = {
  All: {
    icon: HomeIcon,
    theme: DEFAULT_CATEGORY_THEME,
    banner: {
      title: "HOUSEFULL",
      subtitle: "SALE",
      floatingElements: "sparkles",
    },
  },
  Grocery: {
    icon: LocalGroceryStoreIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #FF9F1C, #FFBF69)",
      shadow: "shadow-orange-500/20",
      accent: "text-orange-900",
    },
    banner: {
      title: "SUPERSAVER",
      subtitle: "FRESH & FAST",
      floatingElements: "leaves",
    },
  },
  Wedding: {
    icon: CardGiftcardIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #FF4D6D, #FF8FA3)",
      shadow: "shadow-rose-500/20",
      accent: "text-rose-900",
    },
    banner: { title: "WEDDING", subtitle: "BLISS", floatingElements: "hearts" },
  },
  "Home & Kitchen": {
    icon: KitchenIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #BC6C25, #DDA15E)",
      shadow: "shadow-amber-500/20",
      accent: "text-amber-900",
    },
    banner: { title: "HOME", subtitle: "KITCHEN", floatingElements: "smoke" },
  },
  Electronics: {
    icon: DevicesIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #7209B7, #B5179E)",
      shadow: "shadow-purple-500/20",
      accent: "text-purple-900",
    },
    banner: {
      title: "TECH FEST",
      subtitle: "GADGETS",
      floatingElements: "tech",
    },
  },
  Kids: {
    icon: ChildCareIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #4CC9F0, #A0E7E5)",
      shadow: "shadow-brand-500/20",
      accent: "text-brand-900",
    },
    banner: {
      title: "LITTLE ONE",
      subtitle: "CARE",
      floatingElements: "bubbles",
    },
  },
  "Pet Supplies": {
    icon: PetsIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #FB8500, #FFB703)",
      shadow: "shadow-yellow-500/20",
      accent: "text-yellow-900",
    },
    banner: { title: "PAWSOME", subtitle: "DEALS", floatingElements: "bones" },
  },
  Sports: {
    icon: SportsSoccerIcon,
    theme: {
      gradient: "linear-gradient(to bottom, #4361EE, #4895EF)",
      shadow: "shadow-brand-500/20",
      accent: "text-brand-900",
    },
    banner: { title: "SPORTS", subtitle: "GEAR", floatingElements: "confetti" },
  },
};

const ALL_CATEGORY = {
  id: "all",
  _id: "all",
  name: "All",
  icon: HomeIcon,
  theme: DEFAULT_CATEGORY_THEME,
  headerColor: "#F94701",
  headerFontColor: "#111111",
  headerIconColor: "#111111",
  banner: {
    title: "HOUSEFULL",
    subtitle: "SALE",
    floatingElements: "sparkles",
    textColor: "text-white",
  },
};

const EMPTY_HERO_CONFIG = {
  banners: { items: [] },
  categoryIds: [],
};

const homePageDataCache = new Map();
const headerSectionsMemoryCache = {};
const heroConfigMemoryCache = {};

const getHomePageDataCacheKey = (location) => {
  const lat = Number(location?.latitude);
  const lng = Number(location?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "home:no-location";
  return `home:${lat.toFixed(5)}:${lng.toFixed(5)}`;
};

const FALLBACK_PRODUCT_IMAGE = "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400";

// Persisted home feed: lets the home screen paint instantly on app open with
// the last data seen for this location, then refresh from the API.
const HOME_FEED_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const HOME_FEED_MAX_CHARS = 1500000; // stay well inside localStorage quota

// The home screen is a preview: ask the API for at most this many
// out-of-stock master-catalog placeholders instead of the whole catalog.
// Category and search screens are unchanged and still list every item.
const HOME_MASTER_PREVIEW_LIMIT = 12;

const mapProductForHome = (p) => ({
  ...p,
  id: p._id,
  image: p.mainImage || p.image || FALLBACK_PRODUCT_IMAGE,
  price: p.salePrice || p.price,
  originalPrice: p.price,
  weight: p.weight || "1 unit",
  deliveryTime: "10-30 mins",
});

const extractProductList = (data) => {
  const rawResult = data?.result;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(rawResult?.items)) return rawResult.items;
  if (Array.isArray(rawResult)) return rawResult;
  return [];
};

// Builds every category-derived piece of home state from the raw /categories
// list. Kept pure (no React state) so persisted raw data can be re-hydrated —
// header entries carry icon components, which can't be stored as JSON.
const buildCategoryState = (dbCats = []) => {
  const categoryMap = {};
  const subcategoryMap = {};
  dbCats.forEach((c) => { if (c.type === "category") categoryMap[c._id] = c; else if (c.type === "subcategory") subcategoryMap[c._id] = c; });
  const formattedHeaders = dbCats.filter((cat) => cat.type === "header").map((cat) => {
    const catName = cat.name;
    const meta = CATEGORY_METADATA[catName] || CATEGORY_METADATA[catName.toUpperCase()] || { icon: Sparkles, theme: DEFAULT_CATEGORY_THEME, banner: { title: catName.toUpperCase(), subtitle: "TOP PICKS", floatingElements: "sparkles" } };
    const IconComp = (cat.iconId && ICON_COMPONENTS[cat.iconId]) || meta.icon || Sparkles;
    return { ...cat, id: cat._id, icon: IconComp, theme: meta.theme, banner: { ...meta.banner, textColor: "text-white" } };
  });
  const isAllHeader = (h) => (h.slug?.toLowerCase() === "all") || (h.name?.toLowerCase() === "all");
  const allHeaderFromAdmin = formattedHeaders.find(isAllHeader);
  const mergedAllCategory = allHeaderFromAdmin ? { ...ALL_CATEGORY, headerColor: allHeaderFromAdmin.headerColor || ALL_CATEGORY.headerColor, headerFontColor: allHeaderFromAdmin.headerFontColor || ALL_CATEGORY.headerFontColor, headerIconColor: allHeaderFromAdmin.headerIconColor || ALL_CATEGORY.headerIconColor, icon: allHeaderFromAdmin.icon || ALL_CATEGORY.icon } : ALL_CATEGORY;
  return {
    categoryMap,
    subcategoryMap,
    formattedHeaders,
    categories: [mergedAllCategory, ...formattedHeaders.filter((h) => !isAllHeader(h))],
    activeCategory: mergedAllCategory,
    quickCategories: dbCats.filter((cat) => cat.type === "category").map((cat) => ({ id: cat._id, name: cat.name, image: cat.image || FALLBACK_PRODUCT_IMAGE })),
  };
};

const readPersistedHomeData = (cacheKey) => {
  try {
    const entry = getJSON(STORAGE_KEYS.HOME_FEED_CACHE, null);
    if (!entry || entry.key !== cacheKey || !Array.isArray(entry.dbCats) || !Array.isArray(entry.products)) return null;
    return {
      ...buildCategoryState(entry.dbCats),
      products: entry.products,
      experienceSections: Array.isArray(entry.experienceSections) ? entry.experienceSections : [],
      offerSections: Array.isArray(entry.offerSections) ? entry.offerSections : [],
      heroConfig: entry.heroConfig || null,
    };
  } catch {
    return null;
  }
};

const runWhenIdle = (fn) => {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(fn, { timeout: 2000 });
  } else {
    setTimeout(fn, 0);
  }
};

const persistHomeData = (cacheKey, raw) => {
  runWhenIdle(() => {
    try {
      const payload = { key: cacheKey, ...raw };
      if (JSON.stringify(payload).length > HOME_FEED_MAX_CHARS) {
        removeStorage(STORAGE_KEYS.HOME_FEED_CACHE);
        return;
      }
      setJSON(STORAGE_KEYS.HOME_FEED_CACHE, payload, { ttlMs: HOME_FEED_TTL_MS });
    } catch {
      // Storage full / private mode: the app simply loads from the network.
    }
  });
};

const updatePersistedHeroConfig = (cacheKey, heroConfig) => {
  runWhenIdle(() => {
    try {
      const entry = getJSON(STORAGE_KEYS.HOME_FEED_CACHE, null);
      if (!entry || entry.key !== cacheKey) return;
      setJSON(STORAGE_KEYS.HOME_FEED_CACHE, { ...entry, heroConfig }, { ttlMs: HOME_FEED_TTL_MS });
    } catch {
      // ignore
    }
  });
};

// In-memory cache first (same session: no refetch), then the persisted feed
// (app reopen: paint instantly, refetch in background).
const getCachedHomePageData = (location) => {
  const cacheKey = getHomePageDataCacheKey(location);
  const inMemory = homePageDataCache.get(cacheKey);
  if (inMemory) return inMemory;
  if (cacheKey === "home:no-location") return null;
  return readPersistedHomeData(cacheKey);
};

const Home = () => {
  const { scrollY } = useScroll();
  const { isOpen: isProductDetailOpen } = useProductDetail();
  const { currentLocation } = useLocation();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const quickCatsRef = useRef(null);
  // Read once on mount (the persisted feed is parsed from localStorage).
  const [cachedHomePageData] = useState(() => getCachedHomePageData(currentLocation));
  const fetchSeqRef = useRef(0);

  const { ref: particleContainerRef, isVisible: particlesVisible } = useInViewAnimation();
  const heroRef = useRef(null);
  const [heroVisible, setHeroVisible] = useState(true);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      setHeroVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting), { rootMargin: "0px" });
    const el = heroRef.current;
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [categories, setCategories] = useState(() => cachedHomePageData?.categories || [ALL_CATEGORY]);
  const [activeCategory, setActiveCategory] = useState(() => cachedHomePageData?.activeCategory || ALL_CATEGORY);
  const [products, setProducts] = useState(() => cachedHomePageData?.products || []);
  const productsRef = useRef(cachedHomePageData?.products || []);
  const [quickCategories, setQuickCategories] = useState(() => cachedHomePageData?.quickCategories || []);
  const [isLoading, setIsLoading] = useState(() => !cachedHomePageData);
  const [experienceSections, setExperienceSections] = useState(() => cachedHomePageData?.experienceSections || []);
  const [headerSections, setHeaderSections] = useState([]);
  const [heroConfig, setHeroConfig] = useState(() => cachedHomePageData?.heroConfig || heroConfigMemoryCache.__home__ || EMPTY_HERO_CONFIG);
  const [mobileBannerIndex, setMobileBannerIndex] = useState(0);
  const [isInstantBannerJump, setIsInstantBannerJump] = useState(false);
  const [categoryMap, setCategoryMap] = useState(() => cachedHomePageData?.categoryMap || {});
  const [subcategoryMap, setSubcategoryMap] = useState(() => cachedHomePageData?.subcategoryMap || {});
  const [pendingReturn, setPendingReturn] = useState(null);
  // Coming back to a specific section: render sections right away so the
  // target element exists to scroll to.
  const [hasSectionReturnTarget] = useState(
    () => Boolean(getJSON(STORAGE_KEYS.EXPERIENCE_RETURN, null, { storage: "session" })?.sectionId),
  );
  const renderSectionsImmediately = hasSectionReturnTarget || Boolean(pendingReturn?.sectionId);
  const [offerSections, setOfferSections] = useState(() => cachedHomePageData?.offerSections || []);
  const [noServiceData, setNoServiceData] = useState(null);
  const [lowestPriceProducts, setLowestPriceProducts] = useState(() => cachedHomePageData?.products || []);
  const [lowestPriceLoading, setLowestPriceLoading] = useState(false);
  // Products featured by experience sections but not in the home list
  // (fetched individually by hydrateSelectedSectionProducts), keyed by id.
  const [sectionOnlyProducts, setSectionOnlyProducts] = useState({});
  const sectionOnlyProductsRef = useRef(sectionOnlyProducts);
  useEffect(() => { sectionOnlyProductsRef.current = sectionOnlyProducts; }, [sectionOnlyProducts]);

  useEffect(() => {
    productsRef.current = products || [];
  }, [products]);

  useEffect(() => {
    if (products.length === 0 && !isLoading) {
      import("@/assets/lottie/animation.json").then((m) => setNoServiceData(m.default)).catch(() => {});
    }
  }, [products.length, isLoading]);

  const applyCategoryState = (catState) => {
    setCategoryMap(catState.categoryMap || {});
    setSubcategoryMap(catState.subcategoryMap || {});
    setCategories(catState.categories || [ALL_CATEGORY]);
    setQuickCategories(catState.quickCategories || []);
    setActiveCategory((prev) => {
      const parsed = getJSON(STORAGE_KEYS.EXPERIENCE_RETURN, null, { storage: "session" });
      if (parsed?.headerId) {
        const match = (catState.formattedHeaders || []).find((h) => h._id === parsed.headerId);
        if (match) return match;
      }
      if (!prev || prev._id === "all") return catState.activeCategory || catState.categories?.[0] || ALL_CATEGORY;
      return (catState.categories || []).find((cat) => cat._id === prev._id) || catState.activeCategory || prev;
    });
  };

  const applyHomePageData = (data, { cacheKey, persist = true } = {}) => {
    if (!data) return;
    applyCategoryState(data);
    setProducts(data.products || []);
    setExperienceSections(data.experienceSections || []);
    setOfferSections(data.offerSections || []);
    if (data.heroConfig) setHeroConfig(data.heroConfig);
    if (persist && cacheKey) homePageDataCache.set(cacheKey, data);
  };

  // Each request updates its own part of the page as soon as it returns,
  // instead of waiting for the slowest of the four:
  //  - categories  -> header tabs + quick category slider (slider shows its
  //                   own skeleton until then)
  //  - products + offer sections -> revealed together (both sit above the
  //                   fold, so the top of the page doesn't jump)
  //  - experience sections (below the fold) -> whenever they arrive
  // Whatever is already on screen (session cache or persisted feed) stays
  // visible while fresh data loads; the full-page skeleton is only shown when
  // there is nothing to show yet.
  const fetchData = async ({ forceRefresh = false } = {}) => {
    const cacheKey = getHomePageDataCacheKey(currentLocation);
    if (!forceRefresh) {
      const cached = homePageDataCache.get(cacheKey);
      if (cached) {
        applyHomePageData(cached, { cacheKey, persist: false });
        setIsLoading(false);
        hydrateSelectedSectionProducts(cached.experienceSections, cached.products);
        return;
      }
      // Location changed to one we have a persisted feed for: show it now.
      if (productsRef.current.length === 0 && cacheKey !== "home:no-location") {
        const persisted = readPersistedHomeData(cacheKey);
        if (persisted) applyHomePageData(persisted, { persist: false });
      }
    }

    const requestId = ++fetchSeqRef.current;
    const isCurrent = () => fetchSeqRef.current === requestId;

    setIsLoading(true);
    const hasValidLocation = Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude);
    const productParams = { limit: 36, masterLimit: HOME_MASTER_PREVIEW_LIMIT };
    if (hasValidLocation) {
      productParams.lat = currentLocation.latitude;
      productParams.lng = currentLocation.longitude;
    }

    const nextHomeData = {
      ...buildCategoryState([]),
      products: [],
      experienceSections: [],
      offerSections: [],
      heroConfig: heroConfigMemoryCache.__home__ || EMPTY_HERO_CONFIG,
    };
    const raw = { dbCats: [], products: [], experienceSections: [], offerSections: [] };
    let categoriesOk = false;
    let productsOk = false;

    const categoriesTask = customerApi.getCategories({ homepageOnly: true })
      .then((catRes) => {
        if (!catRes?.data?.success) return;
        const dbCats = catRes.data.results || catRes.data.result || [];
        const catState = buildCategoryState(dbCats);
        raw.dbCats = dbCats;
        Object.assign(nextHomeData, catState);
        categoriesOk = true;
        if (isCurrent()) applyCategoryState(catState);
      })
      .catch((error) => { console.error("Error loading categories:", error); });

    const productsTask = (hasValidLocation
      ? customerApi.getProducts(productParams)
      : Promise.resolve({ data: { success: true, result: { items: [] } } }))
      .then((prodRes) => {
        const list = prodRes?.data?.success ? extractProductList(prodRes.data).map(mapProductForHome) : [];
        nextHomeData.products = list;
        raw.products = list;
        productsOk = true;
      })
      .catch((error) => { console.error("Error loading products:", error); });

    const offerSectionsTask = (hasValidLocation
      ? customerApi.getOfferSections({ lat: currentLocation.latitude, lng: currentLocation.longitude }).catch(() => ({ data: {} }))
      : Promise.resolve({ data: { results: [] } }))
      .then((sectionsRes) => {
        const sectionsList = sectionsRes?.data?.results || sectionsRes?.data?.result || sectionsRes?.data;
        nextHomeData.offerSections = Array.isArray(sectionsList) ? sectionsList : [];
        raw.offerSections = nextHomeData.offerSections;
      });

    const experienceTask = customerApi.getExperienceSections({ pageType: "home" })
      .catch(() => null)
      .then((expRes) => {
        if (!expRes?.data?.success) return;
        const list = expRes.data.result || expRes.data.results;
        nextHomeData.experienceSections = Array.isArray(list) ? list : [];
        raw.experienceSections = nextHomeData.experienceSections;
        if (isCurrent()) setExperienceSections(nextHomeData.experienceSections);
      });

    const aboveFoldTask = Promise.allSettled([productsTask, offerSectionsTask]).then(() => {
      if (!isCurrent()) return;
      // On a failed products request keep whatever is on screen (as before).
      if (productsOk) setProducts(nextHomeData.products);
      setOfferSections(nextHomeData.offerSections);
      setIsLoading(false);
    });

    await Promise.allSettled([categoriesTask, experienceTask, aboveFoldTask]);
    if (!isCurrent()) return;

    // Home sections can feature catalog items that aren't in the (capped)
    // product list; fetch just those so the sections stay complete.
    hydrateSelectedSectionProducts(
      nextHomeData.experienceSections,
      productsOk ? nextHomeData.products : productsRef.current,
    );

    // Only remember a complete, successful load — otherwise the next visit
    // would skip the network and could get stuck on an empty/failed state.
    if (categoriesOk && productsOk) {
      nextHomeData.heroConfig = heroConfigMemoryCache.__home__ || nextHomeData.heroConfig;
      homePageDataCache.set(cacheKey, nextHomeData);
      if (cacheKey !== "home:no-location") {
        persistHomeData(cacheKey, { ...raw, heroConfig: heroConfigMemoryCache.__home__ || null });
      }
    }
  };

  const hydrateSelectedSectionProducts = async (sections = [], existingProducts = productsRef.current) => {
    const selectedProductIds = Array.from(new Set((sections || []).flatMap((s) => s?.displayType === "products" ? (s?.config?.products?.productIds || []) : []).map((id) => String(id || "").trim()).filter(Boolean)));
    if (!selectedProductIds.length) return;
    const existingIds = new Set((existingProducts || []).map((p) => String(p?._id || p?.id || "").trim()));
    const missingIds = selectedProductIds.filter((id) => !existingIds.has(id) && !sectionOnlyProductsRef.current[id]);
    if (!missingIds.length) return;
    try {
      const locationParams = Number.isFinite(currentLocation?.latitude) ? { lat: currentLocation.latitude, lng: currentLocation.longitude } : undefined;
      const missingResults = await Promise.allSettled(missingIds.map((id) => customerApi.getProductById(id, locationParams)));
      const fetchedMissing = missingResults.filter((r) => r.status === "fulfilled").flatMap((r) => { const p = r.value?.data?.result || r.value?.data?.results; return Array.isArray(p) ? p : (p ? [p] : []); }).map((p) => ({ ...p, id: p._id, image: p.mainImage || p.image || "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400", price: p.salePrice || p.price, originalPrice: p.price, weight: p.weight || "1 unit", deliveryTime: "10-30 mins" }));
      // Kept separate from `products` so these only feed the sections that
      // feature them, not the "Lowest Price" grid.
      if (fetchedMissing.length) setSectionOnlyProducts((prev) => { const next = { ...prev }; fetchedMissing.forEach((p) => { const key = String(p?._id || p?.id || "").trim(); if (key) next[key] = p; }); return next; });
    } catch (e) {}
  };

  useEffect(() => {
    // Availability/stock depends on location: drop section-only products
    // fetched for the previous location before loading the new one.
    sectionOnlyProductsRef.current = {};
    setSectionOnlyProducts((prev) => (Object.keys(prev).length ? {} : prev));
    fetchData();
  }, [currentLocation?.latitude, currentLocation?.longitude]);
  const headerSectionsCache = useRef(headerSectionsMemoryCache);
  const heroConfigCache = useRef(heroConfigMemoryCache);

  useEffect(() => {
    const fetchHeaderSections = async () => {
      if (!activeCategory || activeCategory._id === "all") { setHeaderSections([]); return; }
      const cacheKey = activeCategory._id;
      if (headerSectionsCache.current[cacheKey]) { setHeaderSections(headerSectionsCache.current[cacheKey]); return; }
      try {
        const res = await customerApi.getExperienceSections({ pageType: "header", headerId: activeCategory._id });
        if (res.data.success) { const sections = Array.isArray(res.data.result || res.data.results) ? (res.data.result || res.data.results) : []; headerSectionsCache.current[cacheKey] = sections; setHeaderSections(sections); await hydrateSelectedSectionProducts(sections); }
        else setHeaderSections([]);
      } catch (e) { setHeaderSections([]); }
    };
    fetchHeaderSections();
  }, [activeCategory]);

  useEffect(() => {
    const fetchHeroConfig = async () => {
      try {
        const isHeader = activeCategory && activeCategory._id !== "all";
        const cacheKey = isHeader ? activeCategory._id : "__home__";
        if (heroConfigCache.current[cacheKey]) { setHeroConfig(heroConfigCache.current[cacheKey]); return; }
        let payload = null;
        if (isHeader) { const res = await customerApi.getHeroConfig({ pageType: "header", headerId: activeCategory._id }); if (res.data?.success && res.data?.result) payload = res.data.result; }
        if (!payload || (payload.banners?.items?.length === 0 && !payload.categoryIds?.length)) { const homeRes = await customerApi.getHeroConfig({ pageType: "home" }); if (homeRes.data?.success && homeRes.data?.result) payload = homeRes.data.result; }
        const resolved = payload && (payload.banners?.items?.length > 0 || payload.categoryIds?.length > 0) ? { banners: payload.banners || { items: [] }, categoryIds: payload.categoryIds || [] } : { banners: { items: [] }, categoryIds: [] };
        heroConfigCache.current[cacheKey] = resolved;
        if (cacheKey === "__home__") { const homeCacheKey = getHomePageDataCacheKey(currentLocation); const cachedHomeData = homePageDataCache.get(homeCacheKey); if (cachedHomeData) homePageDataCache.set(homeCacheKey, { ...cachedHomeData, heroConfig: resolved }); if (homeCacheKey !== "home:no-location") updatePersistedHeroConfig(homeCacheKey, resolved); }
        setHeroConfig(resolved);
      } catch (e) { setHeroConfig(EMPTY_HERO_CONFIG); }
    };
    fetchHeroConfig();
  }, [activeCategory, currentLocation?.latitude, currentLocation?.longitude]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchCategoryProducts = async () => {
      const hasValidLocation = Number.isFinite(currentLocation?.latitude) && Number.isFinite(currentLocation?.longitude);
      if (!activeCategory || activeCategory._id === "all") {
        setLowestPriceProducts(products);
        setLowestPriceLoading(false);
        return;
      }

      setLowestPriceLoading(true);
      try {
        const productParams = {
          limit: 36,
          masterLimit: HOME_MASTER_PREVIEW_LIMIT,
          headerId: activeCategory._id,
        };
        if (hasValidLocation) {
          productParams.lat = currentLocation.latitude;
          productParams.lng = currentLocation.longitude;
        }
        const res = await customerApi.getProducts(productParams, { signal: controller.signal });
        if (res.data.success) {
          const rawResult = res.data.result;
          const dbProds = Array.isArray(res.data.results)
            ? res.data.results
            : Array.isArray(rawResult?.items)
              ? rawResult.items
              : Array.isArray(rawResult)
                ? rawResult
                : [];
          const mapped = dbProds.map((p) => ({
            ...p,
            id: p._id,
            image: p.mainImage || p.image || "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400",
            price: p.salePrice || p.price,
            originalPrice: p.price,
            weight: p.weight || "1 unit",
            deliveryTime: "10-30 mins"
          }));
          setLowestPriceProducts(mapped);
        } else {
          setLowestPriceProducts([]);
        }
      } catch (error) {
        if (error.name !== "AbortError" && error.code !== "ERR_CANCELED") {
          console.error("Error fetching category products:", error);
          setLowestPriceProducts([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLowestPriceLoading(false);
        }
      }
    };

    fetchCategoryProducts();

    return () => {
      controller.abort();
    };
  }, [activeCategory, products, currentLocation?.latitude, currentLocation?.longitude]);

  useEffect(() => {
    const firstUrl = heroConfig?.banners?.items?.[0]?.imageUrl;
    if (!firstUrl) return;
    const link = document.createElement("link");
    link.rel = "preload"; link.as = "image"; link.href = applyCloudinaryTransform(firstUrl, "f_auto,q_auto,c_scale,w_824");
    link.setAttribute("fetchpriority", "high"); document.head.appendChild(link);
    return () => { if (link.parentNode) link.parentNode.removeChild(link); };
  }, [heroConfig?.banners?.items?.[0]?.imageUrl]);

  useEffect(() => {
    const totalSlides = 3;
    const intervalId = setInterval(() => { setMobileBannerIndex((prev) => prev >= totalSlides - 1 ? prev : prev + 1); }, 3500);
    return () => clearInterval(intervalId);
  }, []);

  const handleBannerTransitionEnd = () => { if (mobileBannerIndex === 2) { setIsInstantBannerJump(true); setMobileBannerIndex(0); } };
  useEffect(() => { if (!isInstantBannerJump) return; const id = requestAnimationFrame(() => setIsInstantBannerJump(false)); return () => cancelAnimationFrame(id); }, [isInstantBannerJump]);

  const productsById = useMemo(() => { const map = { ...sectionOnlyProducts }; products.forEach((p) => { map[p._id || p.id] = p; }); return map; }, [products, sectionOnlyProducts]);
  const effectiveQuickCategories = useMemo(() => {
    const ids = heroConfig.categoryIds || [];
    if (ids.length > 0) { const resolved = ids.map((id) => categoryMap[id]).filter(Boolean).map((c) => ({ id: c._id, name: c.name, image: c.image || "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?auto=format&fit=crop&q=80&w=400&h=400" })); if (resolved.length > 0) return resolved; }
    return quickCategories;
  }, [heroConfig.categoryIds, categoryMap, quickCategories]);

  const sectionsForRenderer = headerSections.length ? headerSections : experienceSections;
  const hasBottomSections = sectionsForRenderer.length > 0;

  // Once the top of the page is on screen, quietly download the bottom
  // sections' code so it is ready by the time the user scrolls down.
  useEffect(() => {
    if (isLoading || !hasBottomSections) return;
    runWhenIdle(() => { loadSectionRenderer().catch(() => {}); });
  }, [isLoading, hasBottomSections]);
  const isMobile = useMemo(() => isMobileOrWebView(), []);
  const opacity = useTransform(scrollY, (heroVisible && !isMobile) ? [0, 300] : [0, 0], [1, 0.6]);
  const y = useTransform(scrollY, (heroVisible && !isMobile) ? [0, 300] : [0, 0], [0, 80]);
  const scale = useTransform(scrollY, (heroVisible && !isMobile) ? [0, 300] : [0, 0], [1, 0.95]);
  const pointerEvents = useTransform(scrollY, (heroVisible && !isMobile) ? [0, 100] : [0, 0], ["auto", "none"]);

  useEffect(() => {
    if (!pendingReturn?.sectionId) return;
    const allSections = headerSections.length ? headerSections : experienceSections;
    if (!allSections.length) return;
    if (allSections.some((s) => s._id === pendingReturn.sectionId)) { const el = document.getElementById(`section-${pendingReturn.sectionId}`); if (el) { el.scrollIntoView({ behavior: "instant", block: "start" }); removeStorage(STORAGE_KEYS.EXPERIENCE_RETURN, { storage: "session" }); setPendingReturn(null); } }
  }, [headerSections, experienceSections, pendingReturn]);

  const renderFloatingElements = (type, isVisible = true) => {
    if (isMobile) return null;
    return null; // Particles were already simplified out earlier
  };

  return (
    <div className={`min-h-screen pt-0 ${products.length === 0 && !isLoading ? "bg-white" : "bg-[#F5F7F8]"}`}>
      <div className={cn("contents", isProductDetailOpen && "hidden md:contents")}>
        <MainLocationHeader categories={categories} activeCategory={activeCategory} onCategorySelect={setActiveCategory} />
      </div>

      {isLoading && products.length === 0 ? (
        <HomeLandingSkeleton />
      ) : products.length === 0 && !isLoading ? (
        <div className="flex flex-col items-center justify-center pt-24 pb-48">
          <div className="w-64 h-64 md:w-96 md:h-96 mb-8">{noServiceData && <Lottie animationData={noServiceData} loop={true} />}</div>
          <h3 className="text-3xl md:text-5xl font-black text-slate-800 text-center uppercase">Service <span className="text-primary">Unavailable</span></h3>
          <p className="text-slate-500 font-bold max-w-md text-center px-10 text-sm md:text-lg opacity-80">Ah! We haven't reached your neighborhood yet.</p>
          <button onClick={() => window.location.reload()} className="mt-12 px-10 py-4 bg-primary text-white font-black rounded-[24px] uppercase text-[13px] tracking-widest transition-all active:scale-95">Check Again</button>
        </div>
      ) : (
        <>
          <OfferSections sections={offerSections} noServiceData={noServiceData} />

          <motion.div ref={heroRef} className="block md:hidden will-change-transform" style={isMobile ? { opacity: 1 } : { opacity, y, scale, pointerEvents }}>
            <div className="relative w-full overflow-hidden">
              {heroConfig.banners?.items?.length ? (
                <ExperienceBannerCarousel section={{ title: "" }} items={heroConfig.banners.items} fullWidth edgeToEdge />
              ) : (
                <div className="w-full h-[190px] bg-[#ecfeff] p-6 relative overflow-hidden flex items-center border-y border-primary/10 shadow-sm">
                  <div className="relative z-10 w-3/5 flex flex-col items-start gap-2">
                    <h4 className="text-2xl font-black text-[#1A1A1A] tracking-tight">Get <span className="text-primary">Products</span></h4>
                    <button className="bg-[#FF1E56] text-white px-6 py-2.5 rounded-2xl font-black text-xs tracking-wide">Order now</button>
                  </div>
                  <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 rounded-full blur-2xl -mt-12 -mr-12" />
                </div>
              )}
            </div>
          </motion.div>

          <PromoMarquee />
          <QuickCategorySlider categories={effectiveQuickCategories} onCategoryClick={(id) => navigate(`/category/${id}`)} />
          <LowestPriceSection products={lowestPriceProducts} isLoading={lowestPriceLoading} onSeeAll={() => navigate("/category/all")} />

          {sectionsForRenderer.length > 0 && (
            <div className="container mx-auto px-4 md:px-8 lg:px-[50px] py-10 md:py-16">
              <DeferredSection
                forceVisible={renderSectionsImmediately}
                placeholder={<BottomSectionsPlaceholder />}
              >
                <Suspense fallback={<BottomSectionsPlaceholder />}>
                  <SectionRenderer sections={sectionsForRenderer} productsById={productsById} categoriesById={categoryMap} subcategoriesById={subcategoryMap} />
                </Suspense>
              </DeferredSection>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Home;
