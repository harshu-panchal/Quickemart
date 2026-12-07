import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Heart, Plus, Minus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useWishlist } from "../../context/WishlistContext";
import { useCart } from "../../context/CartContext";
import { useToast } from "@shared/components/ui/Toast";
import { useCartAnimation } from "../../context/CartAnimationContext";
import { applyCloudinaryTransform } from "@/core/utils/imageUtils";
import { isKnownBrokenImage } from "@/core/utils/imageFallback";
import { ImageOff } from "lucide-react";

import { motion, AnimatePresence } from "framer-motion";
import { Clock } from "lucide-react";

import { useProductDetail } from "../../context/ProductDetailContext";
import { trackProductClickActivity } from "../../utils/activityTracker";

const getItemStockLimit = (item) => {
  if (!item) return 0;
  const variantSku = String(item.variantSku || "").trim();
  if (variantSku) {
    const variants = Array.isArray(item.variants) ? item.variants : [];
    const hit = variants.find(
      (v) => String(v?.sku || "").trim() === variantSku || String(v?.name || "").trim() === variantSku
    );
    return hit ? Number(hit.stock ?? 0) : 0;
  }
  return Number(item.stock ?? 0);
};

const ProductCard = React.memo(
  ({ product, badge, className, compact = false, neutralBg = false, priority = false }) => {
    const { toggleWishlist: toggleWishlistGlobal, isInWishlist } =
      useWishlist();
    const { cart, addToCart, updateQuantity, removeFromCart } = useCart();
    const { showToast } = useToast();
    const { animateAddToCart, animateRemoveFromCart } = useCartAnimation();

    const { openProduct } = useProductDetail();
    const [showHeartPopup, setShowHeartPopup] = React.useState(false);

    const location = useLocation();
    const isWishlistPage = location.pathname === '/wishlist';

    const imageRef = React.useRef(null);

    const productImage = React.useMemo(() => {
      return (
        product?.image ||
        product?.mainImage ||
        (typeof product?.masterProductId === 'object' ? product.masterProductId?.mainImage : null) ||
        (Array.isArray(product?.galleryImages) && product.galleryImages[0] ? product.galleryImages[0] : null) ||
        (typeof product?.masterProductId === 'object' && Array.isArray(product.masterProductId?.galleryImages) ? product.masterProductId.galleryImages[0] : null) ||
        (Array.isArray(product?.images) && product.images[0] ? product.images[0] : null) ||
        ""
      );
    }, [product]);

    const imageSrc = React.useMemo(() => applyCloudinaryTransform(productImage), [productImage]);

    // Shimmer placeholder until the image has actually painted, so cards show
    // a coloured block immediately instead of popping in one by one.
    const [imageReady, setImageReady] = React.useState(false);
    React.useEffect(() => {
      const el = imageRef.current;
      // Already in the browser cache -> no shimmer flash.
      setImageReady(Boolean(el && el.complete && el.naturalWidth > 0));
    }, [imageSrc]);
    const markImageReady = React.useCallback(() => setImageReady(true), []);
    // Which src failed for good. Compared with the current src, so a product
    // whose image changes gets a fresh attempt without a reset effect.
    const [failedImageSrc, setFailedImageSrc] = React.useState(null);
    const imageFailed =
      !imageSrc || failedImageSrc === imageSrc || isKnownBrokenImage(imageSrc);
    const handleImageError = React.useCallback((event) => {
      // The app-wide fallback (core/utils/imageFallback.js) runs first and swaps a
      // failed resized URL for the original. If that original is still loading,
      // keep the shimmer and let its onLoad (or this handler again) decide.
      const el = event.currentTarget;
      if ((el.getAttribute("src") || "") !== imageSrc && !el.complete) return;
      setFailedImageSrc(imageSrc);
    }, [imageSrc]);



    const defaultVariant = React.useMemo(() => {
      const variants = Array.isArray(product?.variants) ? product.variants : [];
      if (variants.length === 0) return null;

      const displayed = Number(product?.price || 0);
      const displayedOriginal = Number(product?.originalPrice || 0);

      const matchesDisplayedPrice = (variant) => {
        const mrp = Number(variant?.price || 0);
        const sale = Number(variant?.salePrice || 0);
        const effective = sale > 0 && sale < mrp ? sale : mrp;

        if (Number.isFinite(displayedOriginal) && displayedOriginal > displayed) {
          // Try to match both (sale + original) when card shows a discount.
          if (effective === displayed && (mrp === displayedOriginal || displayedOriginal === 0)) {
            return true;
          }
        }

        return effective === displayed || mrp === displayed;
      };

      const picked = variants.find(matchesDisplayedPrice) || variants[0];
      const key = String(picked?.sku || picked?.name || "").trim();

      const variantMrp = Number(picked?.price || 0);
      const variantSale = Number(picked?.salePrice || 0);
      const hasDiscount = variantSale > 0 && variantSale < variantMrp;

      return {
        key,
        name: String(picked?.name || "").trim(),
        displayPrice: hasDiscount ? variantSale : (variantMrp || displayed),
        displayOriginalPrice: hasDiscount ? variantMrp : (displayedOriginal > displayed ? displayedOriginal : null),
        discountPercent: hasDiscount ? Math.round(((variantMrp - variantSale) / variantMrp) * 100) : (displayedOriginal > displayed ? Math.round(((displayedOriginal - displayed) / displayedOriginal) * 100) : 0)
      };
    }, [product]);

    const productId = product.id || product._id;
    const variantKey = String(defaultVariant?.key || "").trim();
    const cartKey = `${productId}::${variantKey || ""}`;

    const cartItem = React.useMemo(
      () =>
        cart.find(
          (item) =>
            `${item.id || item._id}::${String(item.variantSku || "").trim()}` ===
            cartKey,
        ),
      [cart, cartKey],
    );
    const quantity = cartItem ? cartItem.quantity : 0;
    const isWishlisted = isInWishlist(product.id || product._id);

    const handleProductClick = React.useCallback(
      (e) => {
        trackProductClickActivity(product);
        if (openProduct) {
          e.preventDefault();
          openProduct(product);
        }
      },
      [openProduct, product],
    );

    const toggleWishlist = React.useCallback(
      (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!isWishlisted) {
          setShowHeartPopup(true);
          setTimeout(() => setShowHeartPopup(false), 1000);
        }

        toggleWishlistGlobal(product);
        showToast(
          isWishlisted
            ? `${product.name} removed from wishlist`
            : `${product.name} added to wishlist`,
          isWishlisted ? "info" : "success",
        );
      },
      [isWishlisted, toggleWishlistGlobal, product, showToast],
    );

    const handleAddToCart = React.useCallback(
      async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (product.isStoreOpen === false) {
          showToast(`The store for "${product.name}" is currently offline or closed.`, "error");
          return;
        }

        // If the product has multiple variants, open the product detail sheet
        // so the user can select which variant they want to add.
        const variants = Array.isArray(product?.variants) ? product.variants : [];
        if (variants.length > 1 && openProduct) {
          openProduct(product);
          return;
        }

        // Multi-seller validation before animation
        if (cart.length > 0) {
          const cartSellerId = String(cart[0].sellerId?._id || cart[0].sellerId || "");
          const productSellerId = String(product.sellerId?._id || product.sellerId || "");
          if (cartSellerId && productSellerId && cartSellerId !== productSellerId) {
            showToast("You can only add items from the same store. Please clear your cart first.", "error");
            return;
          }
        }

        // Stock limit validation before animation
        const mockItem = { ...product, variantSku: variantKey };
        const stockLimit = getItemStockLimit(mockItem);
        const existingItemBefore = cart.find(
          (item) => `${item.id || item._id}::${String(item.variantSku || "").trim()}` === `${product.id || product._id}::${variantKey || ""}`,
        );
        const previousQty = existingItemBefore ? existingItemBefore.quantity : 0;
        if (previousQty + 1 > stockLimit) {
          showToast(`Only ${stockLimit} items available in stock.`, "error");
          return;
        }

        if (imageRef.current) {
          animateAddToCart(
            imageRef.current.getBoundingClientRect(),
            productImage,
          );
        }
        await addToCart({
          ...product,
          image: productImage,
          variantSku: variantKey,
          variantName: defaultVariant?.name || "",
        });

        if (isWishlistPage && isWishlisted) {
          toggleWishlistGlobal(product);
        }
      },
      [animateAddToCart, product, addToCart, variantKey, defaultVariant?.name, openProduct, isWishlistPage, isWishlisted, toggleWishlistGlobal, showToast, cart],
    );

    const handleIncrement = React.useCallback(
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (product.isStoreOpen === false) {
          showToast(`The store for "${product.name}" is currently offline or closed.`, "error");
          return;
        }
        updateQuantity(productId, 1, variantKey);
      },
      [updateQuantity, productId, variantKey, product.isStoreOpen, product.name, showToast],
    );

    const handleDecrement = React.useCallback(
      (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (quantity === 1) {
          animateRemoveFromCart(productImage);
          removeFromCart(productId, variantKey);
        } else {
          updateQuantity(productId, -1, variantKey);
        }
      },
      [
        quantity,
        animateRemoveFromCart,
        productImage,
        removeFromCart,
        productId,
        updateQuantity,
        variantKey,
      ],
    );

    return (
      <div
        className={cn(
          "flex-shrink-0 w-full rounded-xl sm:rounded-2xl overflow-hidden flex flex-col h-full shadow-sm cursor-pointer transition-all duration-300 hover:scale-[1.02]",
          compact
            ? "bg-white border-[1.5px] border-brand-50 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.08)]"
            : neutralBg
              ? "bg-white border border-slate-100 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.08)]"
              : "bg-primary/10 border border-primary/20",
          className,
        )}
        onClick={handleProductClick}>
        {/* Top Image Section */}
        <div className="relative">
          {/* Badge (Custom or Discount) */}
          {(badge ||
            product.discount ||
            defaultVariant?.discountPercent > 0) && (
              <div
                className={cn(
                  "absolute z-10 bg-primary text-primary-foreground font-[900] rounded-md shadow-sm uppercase tracking-wider flex items-center justify-center",
                  compact
                    ? "top-1.5 left-1.5 px-1 py-0.5 text-[6.5px]"
                    : "top-1.5 left-1.5 px-1 py-0.5 text-[6.5px] sm:top-2 sm:left-2 sm:px-1.5 sm:py-0.5 sm:text-[8px] md:top-2.5 md:left-2.5 md:px-2 md:py-1 md:text-[9px]",
                )}>
                {badge ||
                  product.discount ||
                  `${defaultVariant?.discountPercent}% OFF`}
              </div>
            )}

          <button
            onClick={toggleWishlist}
            className={cn(
              "absolute z-10 bg-white/90 backdrop-blur-sm rounded-full shadow-lg flex items-center justify-center cursor-pointer hover:bg-white transition-all active:scale-90",
              compact
                ? "top-1.5 right-1.5 h-6 w-6"
                : "top-1.5 right-1.5 h-6 w-6 sm:top-2 sm:right-2 sm:h-7 sm:w-7 md:h-8 md:w-8",
            )}>
            <motion.div
              whileTap={{ scale: 0.8 }}
              animate={isWishlisted ? { scale: [1, 1.2, 1] } : {}}>
              <Heart
                size={compact ? 10 : 11}
                className={cn(
                  isWishlisted
                    ? "text-red-500 fill-current"
                    : "text-neutral-400",
                )}
              />
            </motion.div>
          </button>

          <AnimatePresence>
            {showHeartPopup && (
              <motion.div
                initial={{ scale: 0.5, opacity: 1, y: 0 }}
                animate={{ scale: 2, opacity: 0, y: -40 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.8, ease: "easeOut" }}
                className="absolute top-3 right-3 z-50 pointer-events-none text-red-500">
                <Heart size={20} fill="currentColor" />
              </motion.div>
            )}
          </AnimatePresence>

          <div
            className={cn(
              "relative block w-full overflow-hidden flex items-center justify-center transition-transform duration-500 group-hover:scale-105 aspect-square",
              compact || neutralBg ? "bg-white/70" : "bg-white/50"
            )}>
            {imageFailed ? (
              // Image file missing/unreachable: a calm placeholder instead of a
              // broken-image icon or an endless shimmer.
              <div
                role="img"
                aria-label={product.name}
                className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-slate-100 text-slate-400"
              >
                <ImageOff size={compact ? 20 : 26} strokeWidth={1.75} aria-hidden="true" />
                <span className="px-2 text-center text-[9px] font-semibold leading-tight line-clamp-2">
                  {product.name}
                </span>
              </div>
            ) : (
              <>
                {!imageReady && (
                  <div aria-hidden="true" className="absolute inset-0 skeleton-shimmer rounded-lg" />
                )}
                <img
                  ref={imageRef}
                  src={imageSrc}
                  alt={product.name}
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority ? "high" : "auto"}
                  decoding="async"
                  onLoad={markImageReady}
                  onError={handleImageError}
                  className={cn(
                    "relative w-full h-full object-cover mix-blend-multiply transition-opacity duration-300",
                    imageReady ? "opacity-100" : "opacity-0"
                  )}
                />
              </>
            )}
          </div>
        </div>

        {/* Info Section */}
        <div
          className={cn(
            "flex flex-col flex-1",
            compact
              ? "p-1.5 pt-1 gap-0"
              : "bg-white/40 p-1.5 pt-1.5 sm:p-2.5 sm:pt-3 gap-0.5",
          )}>
          <div className="flex items-center gap-1 mb-0.5 sm:gap-1.5 sm:mb-1">
            <div
              className={cn(
                "border-[1.5px] border-primary rounded-full flex items-center justify-center",
                compact ? "h-2 w-2" : "h-2 w-2 sm:h-3 sm:w-3",
              )}>
              <div
                className={cn(
                  "bg-primary rounded-full",
                  compact ? "h-0.5 w-0.5" : "h-0.5 w-0.5 sm:h-1 sm:w-1",
                )}
              />
            </div>
            <div
              className={cn(
                "bg-brand-50 text-brand-600 font-bold rounded px-1 py-0 tracking-wide truncate max-w-[90%]",
                compact ? "text-[7.5px]" : "text-[7.5px] sm:text-[8.5px] md:text-[9px]",
              )}>
              {product.weight || "1 unit"}
            </div>
            {Number(product.averageRating || 0) > 0 && (
              <div className="ml-auto flex items-center gap-0.5 bg-amber-50 text-amber-700 font-black px-1.5 py-0.5 rounded text-[8px] sm:text-[9px]">
                <Star size={10} className="fill-amber-400 text-amber-400" />
                <span>{Number(product.averageRating).toFixed(1)}</span>
              </div>
            )}
          </div>

          <div className={cn(compact ? "h-7 sm:h-8" : "h-7 sm:h-8 md:h-9")}>
            <h4
              className={cn(
                "font-[600] text-[#1A1A1A] leading-tight line-clamp-2",
                compact ? "text-[9.5px] sm:text-[10.5px]" : "text-[10px] sm:text-[11.5px] md:text-[13px]",
              )}>
              {product.name}
            </h4>
          </div>

          {/* Delivery Time & Unit info */}
          <div className="flex items-center gap-0.5 text-gray-500 mt-0.5 mb-1 sm:gap-1 sm:mt-1 sm:mb-1.5">
            <Clock size={compact ? 8 : 9} className="text-primary/80 flex-shrink-0" />
            <span
              className={cn(
                "font-semibold truncate",
                compact ? "text-[7.5px]" : "text-[8px] sm:text-[9px] md:text-[10px]",
              )}>
              {product.deliveryTime || "10-30 mins"}
            </span>
          </div>

          {/* Price Row / ADD Button Combination */}
          {(() => {
            const priceVal = Number(defaultVariant?.displayPrice || product.price || 0);
            const stockVal = Number(product.stock || 0);
            const variantSku = String(defaultVariant?.key || "").trim();
            const matchingVariant = variantSku && Array.isArray(product?.variants)
              ? product.variants.find(v => String(v.sku || "").trim() === variantSku || String(v.name || "").trim() === variantSku)
              : null;
            const effectiveStock = matchingVariant ? Number(matchingVariant.stock ?? 0) : stockVal;
            const isItemOutOfStock = product.isOutOfStock || effectiveStock <= 0 || priceVal <= 0;

            return (
              <div className="mt-auto flex items-center justify-between gap-0.5 sm:gap-1 min-h-[28px] sm:min-h-[32px]">
                <div className="flex flex-col min-w-0">
                  {isItemOutOfStock ? (
                    <span className={cn(
                      "font-black text-rose-600 uppercase tracking-wide truncate",
                      compact ? "text-[9px]" : "text-[9px] sm:text-[10px] md:text-xs",
                    )}>
                      OUT OF STOCK
                    </span>
                  ) : (
                    <>
                      <span
                        className={cn(
                          "font-[1000] text-[#1A1A1A] leading-tight truncate",
                          compact ? "text-[10px] sm:text-[11px]" : "text-[10.5px] sm:text-[12px] md:text-sm",
                        )}>
                        ₹{defaultVariant?.displayPrice || product.price}
                      </span>
                      {defaultVariant?.displayOriginalPrice && (
                        <span
                          className={cn(
                            "font-medium text-gray-400 line-through leading-none truncate",
                            compact ? "text-[7.5px]" : "text-[7.5px] sm:text-[8.5px] md:text-[10px]",
                          )}>
                          ₹{defaultVariant.displayOriginalPrice}
                        </span>
                      )}
                    </>
                  )}
                </div>

                {/* ADD Button / Quantity Selector */}
                {!isItemOutOfStock && (
                  <div className="flex flex-shrink-0">
                    {quantity > 0 ? (
                      <div
                        className={cn(
                          "flex items-center bg-white border-[1.5px] border-primary rounded-lg p-0.5 justify-between",
                          compact ? "min-w-[50px]" : "min-w-[52px] sm:min-w-[65px] md:min-w-[90px]",
                        )}>
                        <button
                          onClick={handleDecrement}
                          className="p-0.5 px-0.5 text-primary active:scale-90 transition-transform">
                          <Minus size={compact ? 9 : 10} strokeWidth={3.5} />
                        </button>
                        <span
                          className={cn(
                            "font-black text-primary",
                            compact ? "text-[9px]" : "text-[9.5px] sm:text-[11px] md:text-sm",
                          )}>
                          {quantity}
                        </span>
                        <button
                          onClick={handleIncrement}
                          className="p-0.5 px-0.5 text-primary active:scale-90 transition-transform">
                          <Plus size={compact ? 9 : 10} strokeWidth={3.5} />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={handleAddToCart}
                        className={cn(
                          "bg-white border-[1.5px] border-primary text-primary rounded-lg font-black shadow-sm hover:bg-primary/5 mb-0 transition-all uppercase tracking-wide leading-none active:scale-95",
                          compact
                            ? "px-2 py-0.5 text-[9px]"
                            : "px-2 py-1 text-[9.5px] sm:px-4 sm:py-1.5 sm:text-[11px] md:px-6 md:py-2 md:text-sm",
                        )}>
                        ADD
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    );
  },
);

export default ProductCard;
