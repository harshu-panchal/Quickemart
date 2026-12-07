import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { applyCloudinaryTransform } from '@/core/utils/imageUtils';

import ProductCard from '../components/shared/ProductCard';
import ProductDetailSheet from '../components/shared/ProductDetailSheet';
import { useProductDetail } from '../context/ProductDetailContext';
import { customerApi } from '../services/customerApi';
import MiniCart from '../components/shared/MiniCart';
import { useLocation as useAppLocation } from '../context/LocationContext';
import LazyLottie from '@shared/components/LazyLottie';
import InfiniteScrollSentinel from '@shared/components/InfiniteScrollSentinel';
import { CategoryPageSkeleton, ProductCardSkeleton } from '../components/skeletons';
import { usePagedProducts } from '../hooks/usePagedProducts';

const PAGE_SIZE = 24;

const matchesCat = (item, target) => {
    if (!item || !target) return false;
    const targetStr = String(target).trim().toLowerCase();
    const targetNorm = targetStr.replace(/-/g, ' ');
    const idMatch = item._id?.toString() === String(target);
    const slugMatch = item.slug?.toString().toLowerCase() === targetStr;
    const nameMatch = item.name?.toString().toLowerCase().replace(/-/g, ' ') === targetNorm;
    return idMatch || slugMatch || nameMatch;
};

// catId may point to a header, a category, or a subcategory - resolve it at
// whichever level it lives so the page and sidebar populate correctly.
const resolveCategory = (tree, catId) => {
    for (const header of tree) {
        if (matchesCat(header, catId)) return { currentCat: header, sidebarChildren: header.children || [] };
        for (const cat of header.children || []) {
            if (matchesCat(cat, catId)) return { currentCat: cat, sidebarChildren: cat.children || [] };
            for (const sub of cat.children || []) {
                // Show sibling subcategories under the same parent category.
                if (matchesCat(sub, catId)) return { currentCat: sub, sidebarChildren: cat.children || [] };
            }
        }
    }
    return { currentCat: null, sidebarChildren: [] };
};

const GridSkeleton = ({ count = 6 }) =>
    Array.from({ length: count }).map((_, i) => <ProductCardSkeleton key={`sk-${i}`} compact={true} />);

const CategoryProductsPage = () => {
    const { categoryName: catId } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { currentLocation } = useAppLocation();
    const { isOpen: isProductDetailOpen } = useProductDetail();

    const activeSubFromNav = location.state?.activeSubcategoryId || 'all';
    const [selectedSubCategory, setSelectedSubCategory] = useState(activeSubFromNav);
    // Reset the subcategory when the category (or the one requested by the
    // link) changes - adjusted during render, no extra effect pass.
    const navKey = `${catId}|${activeSubFromNav}`;
    const [lastNavKey, setLastNavKey] = useState(navKey);
    if (lastNavKey !== navKey) {
        setLastNavKey(navKey);
        setSelectedSubCategory(activeSubFromNav);
    }

    const [categoryTree, setCategoryTree] = useState(null);
    const [categoryLoading, setCategoryLoading] = useState(true);

    const lat = currentLocation?.latitude;
    const lng = currentLocation?.longitude;
    const hasValidLocation = Number.isFinite(lat) && Number.isFinite(lng);

    // Products load 24 at a time from the server (with the subcategory filter
    // applied there) instead of downloading the whole catalog up front.
    const productParams = useMemo(() => {
        if (!hasValidLocation) return null;
        return {
            categoryId: selectedSubCategory !== 'all' ? selectedSubCategory : catId,
            lat,
            lng,
        };
    }, [hasValidLocation, selectedSubCategory, catId, lat, lng]);

    const {
        items: products,
        isLoading: productsLoading,
        isError: productsError,
        isLoadingMore,
        hasMore,
        loadMore,
        retry,
    } = usePagedProducts(productParams, { pageSize: PAGE_SIZE });

    useEffect(() => {
        let cancelled = false;
        customerApi
            .getCategories({ tree: true })
            .then((res) => {
                if (cancelled) return;
                const tree = res?.data?.success ? res.data.results || res.data.result || [] : [];
                setCategoryTree(Array.isArray(tree) ? tree : []);
            })
            .catch((error) => {
                console.error('Error fetching categories:', error);
                if (!cancelled) setCategoryTree([]);
            })
            .finally(() => {
                if (!cancelled) setCategoryLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const { category, subCategories } = useMemo(() => {
        const { currentCat, sidebarChildren } = resolveCategory(categoryTree || [], catId);
        let resolved = currentCat;
        // Fallback: category not in the tree -> use the products' category reference.
        if (!resolved && products.length > 0) {
            const firstProdCat = products[0]?.categoryId || products[0]?.subcategoryId?.categoryId;
            if (firstProdCat && typeof firstProdCat === 'object') resolved = firstProdCat;
        }
        if (!resolved) return { category: null, subCategories: [{ id: 'all', name: 'All', icon: '' }] };
        const categoryImg = resolved.image || resolved.icon || (sidebarChildren.find((s) => s.image)?.image) || '';
        return {
            category: resolved,
            subCategories: [
                { id: 'all', name: 'All', icon: categoryImg },
                ...sidebarChildren.map((s) => ({ id: s._id, name: s.name, icon: s.image || s.icon || categoryImg })),
            ],
        };
    }, [categoryTree, catId, products]);

    const isAllSelected = selectedSubCategory === 'all';
    // Full-page skeleton only for the first paint; switching subcategory keeps
    // the sidebar and shows skeleton cards in the grid.
    const showPageSkeleton = hasValidLocation && (categoryLoading || (productsLoading && isAllSelected));
    const showEmptyCategory = hasValidLocation && !productsLoading && products.length === 0 && isAllSelected;
    const title = category?.name || (catId === 'all' ? 'All Products' : catId);

    return (
        <div className="flex flex-col min-h-screen bg-white max-w-md mx-auto relative font-sans">
            {/* Header */}
            <header className={cn(
                "sticky top-0 z-50 bg-white border-b border-gray-50 px-4 py-4 flex items-center justify-between",
                isProductDetailOpen && "hidden md:flex"
            )}>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-1 hover:bg-gray-50 rounded-full transition-colors"
                    >
                        <ChevronLeft size={24} className="text-gray-900" />
                    </button>
                    {categoryLoading && !category ? (
                        <div className="h-5 w-32 rounded-full bg-gray-200 animate-pulse" />
                    ) : (
                        <h1 className="text-[18px] font-bold text-gray-800 tracking-tight">
                            {title}
                        </h1>
                    )}
                </div>

            </header>

            <div className="flex flex-1 relative items-start">
                {!hasValidLocation ? (
                    <div className="w-full flex-1 py-20 px-8 flex flex-col items-center justify-center text-center">
                        <h3 className="text-2xl font-[1000] text-slate-800 tracking-tighter mb-4 uppercase">
                            Set Your <span className="text-primary">Location</span>
                        </h3>
                        <p className="text-slate-500 font-bold text-sm max-w-[280px] mb-8 leading-relaxed">
                            Share your location to see products and delivery availability in your area.
                        </p>
                    </div>
                ) : showPageSkeleton ? (
                    <CategoryPageSkeleton />
                ) : showEmptyCategory ? (
                    <div className="w-full flex-1 py-20 px-8 flex flex-col items-center justify-center text-center">
                        <div className="w-64 h-64 mb-6">
                            <EmptyStateAnimation />
                        </div>
                        <h3 className="text-2xl font-[1000] text-slate-800 tracking-tighter mb-4 uppercase">
                            {productsError ? "Couldn't Load Products" : 'No Products Found'}
                        </h3>
                        <p className="text-slate-500 font-bold text-sm max-w-[280px] mb-8 leading-relaxed">
                            {productsError
                                ? 'Please check your internet connection and try again.'
                                : 'There are no products available in this category right now. Please check back later.'}
                        </p>
                        <button
                            onClick={retry}
                            className="px-10 py-4 bg-slate-900 text-white rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-slate-800 active:scale-95 transition-all shadow-xl shadow-black/10"
                        >
                            Try Refreshing
                        </button>
                    </div>
                ) : (
                    <>
                        {/* Sidebar */}
                        <aside className="w-[70px] border-r border-gray-50 flex flex-col bg-white overflow-y-auto hide-scrollbar sticky top-[60px] h-[calc(100vh-60px)] pb-32 flex-shrink-0">
                            {subCategories.map((cat) => (
                                <button
                                    key={cat.id}
                                    onClick={() => setSelectedSubCategory(cat.id)}
                                    className={cn(
                                        "flex flex-col items-center py-4 px-1 gap-2 transition-all relative border-l-4",
                                        selectedSubCategory === cat.id
                                            ? "bg-[#F7FCF5] border-primary"
                                            : "border-transparent hover:bg-gray-50"
                                    )}
                                >
                                    <div className={cn(
                                        "w-14 h-14 rounded-2xl flex items-center justify-center p-1.5 transition-all duration-300 overflow-hidden",
                                        selectedSubCategory === cat.id ? "scale-110" : "opacity-100"
                                    )}>
                                        {cat.icon ? (
                                            <img
                                                src={applyCloudinaryTransform(cat.icon)}
                                                alt={cat.name}
                                                loading="lazy"
                                                className="w-full h-full object-contain"
                                                onError={(e) => {
                                                    e.currentTarget.style.display = 'none';
                                                }}
                                            />
                                        ) : (
                                            <div className="w-full h-full bg-slate-100 rounded-xl flex items-center justify-center text-slate-400 font-black text-xs">
                                                {cat.name ? cat.name.substring(0, 2).toUpperCase() : 'ALL'}
                                            </div>
                                        )}
                                    </div>
                                    <span className={cn(
                                        "text-[10px] text-center font-bold font-sans leading-tight px-1",
                                        selectedSubCategory === cat.id ? "text-primary" : "text-gray-600"
                                    )}>
                                        {cat.name}
                                    </span>
                                </button>
                            ))}
                        </aside>

                        {/* Content */}
                        <main className="flex-1 p-2 pb-24 bg-white space-y-4 overflow-x-hidden">
                            {!productsLoading && products.length === 0 ? (
                                <div className="py-16 px-4 text-center">
                                    <p className="text-slate-500 font-bold text-sm">
                                        {productsError ? "Couldn't load products." : 'No products in this section yet.'}
                                    </p>
                                    {productsError && (
                                        <button onClick={retry} className="mt-4 text-sm font-black text-primary">
                                            Try again
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 gap-x-1.5 gap-y-2.5">
                                    {products.map((product, index) => (
                                        <ProductCard
                                            key={product.id}
                                            product={product}
                                            compact={true}
                                            priority={index < 6}
                                        />
                                    ))}
                                    {(productsLoading || isLoadingMore) && <GridSkeleton count={productsLoading ? 9 : 6} />}
                                </div>
                            )}
                            <InfiniteScrollSentinel
                                onVisible={loadMore}
                                disabled={!hasMore || isLoadingMore}
                                watchKey={products.length}
                            />
                        </main>
                    </>
                )}
            </div>

            <MiniCart />
            <ProductDetailSheet />

            <style dangerouslySetInnerHTML={{
                __html: `
                    .hide-scrollbar::-webkit-scrollbar {
                        display: none;
                    }
                    .hide-scrollbar {
                        -ms-overflow-style: none;
                        scrollbar-width: none;
                    }
                `}} />
        </div>
    );
};

// The "no products" animation is decorative: load it (and the Lottie player)
// only when the empty state is actually shown.
const EmptyStateAnimation = () => {
    const [animationData, setAnimationData] = useState(null);
    useEffect(() => {
        let cancelled = false;
        import('@/assets/lottie/animation.json')
            .then((m) => {
                if (!cancelled) setAnimationData(m.default);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);
    return animationData ? <LazyLottie animationData={animationData} loop={true} /> : <div className="w-64 h-64" />;
};

export default CategoryProductsPage;
