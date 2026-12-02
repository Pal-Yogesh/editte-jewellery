"use client";

import { useEffect, useActionState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { addToCartAction } from "@/app/actions/cart";
import { addToWishlistAction } from "@/app/actions/wishlist";
import type { ProductDetail } from "@/lib/products";
import ShippingEstimator from "./ShippingEstimator";
import ProductImageSlider from "./ProductImageSlider";
import ExpandableDescription from "./ExpandableDescription";

/** House copy shown under every product description. */
const CRAFT_NOTE =
  "Each creation is inspired by timeless heirloom jewellery and crafted to carry an antique finish. Every piece is made by hand, not machine.";

interface Props {
  product: ProductDetail;
  vendorPincode: string;
  vendorCity: string;
  vendorState: string;
  vendorBrand: string;
  isLoggedIn: boolean;
}

export default function ProductDetailClient({
  product,
  vendorPincode,
  vendorCity,
  vendorState,
  vendorBrand,
  isLoggedIn,
}: Props) {
  const router = useRouter();
  const images = product.media.filter((m) => m.kind === "image");
  const video = product.media.find((m) => m.kind === "video");

  const [cartState, cartAction, cartPending] = useActionState(addToCartAction, undefined);
  const [buyState, buyAction, buyPending] = useActionState(addToCartAction, undefined);
  const [wishState, wishAction, wishPending] = useActionState(addToWishlistAction, undefined);

  const inStock = product.quantity > 0;

  // "Buy Now" is "add to cart, then straight to checkout".
  useEffect(() => {
    if (buyState?.success) router.push("/dashboard/cart");
  }, [buyState?.success, router]);

  const offers = [
    product.discountPercent > 0
      ? `Save ${product.discountPercent}% — ₹${(product.price - product.finalPrice).toLocaleString("en-IN")} off the listed price`
      : "Get 10% off on your first order — Use code EDITTE10",
    "Ships within 1–2 business days",
  ];

  const details = [
    product.metal && { label: "Material", value: product.metal },
    product.weightGrams > 0 && { label: "Weight", value: `${product.weightGrams} g` },
    product.size && { label: "Size", value: product.size },
    product.colors.length > 0 && { label: "Colour", value: product.colors.join(", ") },
    product.sku && { label: "SKU", value: product.sku },
  ].filter(Boolean) as { label: string; value: string }[];

  const hiddenFields = (
    <>
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="name" value={product.title} />
      <input type="hidden" name="image" value={images[0]?.url ?? ""} />
      <input type="hidden" name="price" value={product.finalPrice} />
      <input type="hidden" name="category" value={product.categorySlug} />
    </>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
      {/* ── Left: Images ── */}
      <div>
        {/* Auto-advancing slider with manual prev/next, dots and thumbnails */}
        <ProductImageSlider
          images={images}
          alt={product.title}
          discountPercent={product.discountPercent}
        />

        {/* Vendor video, when one was uploaded */}
        {video && (
          <video
            src={video.url}
            controls
            playsInline
            className="w-full mt-4 bg-sand/20"
          />
        )}
      </div>

      {/* ── Right: Info ── */}
      <div className="flex flex-col">
        {/* Badge */}
        <span className="inline-flex items-center gap-2 text-sm tracking-[0.2em] uppercase text-sage mb-3">
          <span className="w-5 h-px bg-sage" />
          {product.quantity === 1
            ? "Collector's Item — Single Piece Only"
            : product.category}
        </span>

        {/* Brand */}
        <p className="text-base tracking-[0.2em] uppercase text-ink/40 mb-1">
          {vendorBrand}
        </p>

        {/* Name */}
        <h1
          className="font-heading text-cacao leading-tight mb-4"
          style={{ fontSize: "clamp(2.5rem, 5vw, 3.75rem)" }}
        >
          {product.title}
        </h1>

        {/* Price */}
        <div className="flex items-baseline gap-3 mb-6">
          <p className="font-heading text-cacao text-4xl font-numeric">
            ₹ {product.finalPrice.toLocaleString("en-IN")}
          </p>
          {product.discountPercent > 0 && (
            <p className="text-ink/30 line-through text-lg font-numeric">
              ₹ {product.price.toLocaleString("en-IN")}
            </p>
          )}
        </div>

        {/* Offers */}
        <div className="flex flex-col gap-2.5 mb-6">
          {offers.map((offer) => (
            <div key={offer} className="flex items-start gap-2">
              <span className="text-sage text-base mt-0.5">✦</span>
              <p className="text-base text-ink/50">{offer}</p>
            </div>
          ))}
        </div>

        {/* Stock */}
        <div className="flex items-center gap-2 mb-6">
          <span className={`w-2.5 h-2.5 rounded-full ${inStock ? "bg-sage" : "bg-ruby"}`} />
          <span className="text-base text-ink/50">
            {inStock
              ? product.quantity <= 3
                ? `Only ${product.quantity} left`
                : "In stock"
              : "Out of stock"}
          </span>
        </div>

        {/* Buttons */}
        {isLoggedIn ? (
          <div className="flex flex-col gap-3 mb-8">
            <form action={cartAction}>
              {hiddenFields}
              <button
                type="submit"
                disabled={cartPending || !inStock}
                className="w-full bg-rose hover:bg-cacao text-white text-sm tracking-[0.18em] uppercase py-4 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {cartPending
                  ? "Adding…"
                  : cartState?.success
                    ? "Added to Cart ✓"
                    : "Add to Cart"}
              </button>
            </form>

            <form action={buyAction}>
              {hiddenFields}
              <button
                type="submit"
                disabled={buyPending || !inStock}
                className="w-full bg-cacao hover:bg-sage text-white hover:text-cacao text-sm tracking-[0.18em] uppercase py-4 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {buyPending ? "Taking you to checkout…" : "Buy Now"}
              </button>
            </form>

            <form action={wishAction}>
              {hiddenFields}
              <button
                type="submit"
                disabled={wishPending}
                className="w-full border border-cacao/20 hover:border-cacao text-cacao text-sm tracking-[0.18em] uppercase py-4 transition-colors disabled:opacity-40"
              >
                {wishPending
                  ? "Saving…"
                  : wishState?.success
                    ? "In Wishlist ♥"
                    : "♡ Add to Wishlist"}
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col gap-3 mb-8">
            <Link
              href="/auth/login"
              className="w-full bg-rose hover:bg-cacao text-white text-sm tracking-[0.18em] uppercase py-4 text-center transition-colors"
            >
              Sign in to Buy
            </Link>
            <p className="text-sm text-ink/40 text-center">
              Sign in to add this piece to your cart or wishlist.
            </p>
          </div>
        )}

        {/* Divider */}
        <div className="h-px bg-ink/10 mb-6" />

        {/* Description — compact preview with Read More / Read Less */}
        {product.description && <ExpandableDescription text={product.description} />}
        <p className="text-sm text-ink/35 italic leading-relaxed mb-6">
          {CRAFT_NOTE}
        </p>

        {/* Details */}
        {details.length > 0 && (
          <div className="flex flex-col gap-3 mb-6">
            {details.map((d) => (
              <div key={d.label} className="flex items-center gap-3">
                <span className="text-sm tracking-[0.12em] uppercase text-ink/40 w-24 shrink-0">
                  {d.label}
                </span>
                <span className="text-base text-ink/70 font-numeric">{d.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Divider */}
        <div className="h-px bg-ink/10 mb-6" />

        {/* Vendor */}
        <div className="bg-sand/25 p-4 mb-6">
          <p className="text-sm tracking-[0.2em] uppercase text-ink/40 mb-1">
            Sold by
          </p>
          <p className="text-lg text-cacao">{vendorBrand}</p>
          {vendorCity && vendorState && (
            <p className="text-base text-ink/40 mt-0.5">
              Ships from {vendorCity}, {vendorState}
            </p>
          )}
        </div>

        {/* Shipping */}
        <ShippingEstimator
          vendorPincode={vendorPincode}
          productMrp={product.finalPrice}
          weightGrams={product.weightGrams}
        />
      </div>
    </div>
  );
}
