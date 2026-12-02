import {
  getColours,
  getDesigners,
  getMaterials,
  getPriceRange,
  getProductTypes,
  getSizes,
} from "@/lib/categoryProducts";
import { searchProducts } from "@/lib/products";
import { getSession } from "@/lib/session";
import CategoryPageClient from "@/app/category/[slug]/CategoryPageClient";
import SiteNavbar from "@/components/SiteNavbar";
import Footer from "@/components/Footer";
import Link from "next/link";
import Image from "next/image";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return { title: q ? `"${q}" — Search — editte` : "Search — editte" };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();

  const [products, session] = await Promise.all([
    query ? searchProducts(query) : Promise.resolve([]),
    getSession(),
  ]);

  const productTypes = getProductTypes(products);
  const designers = getDesigners(products);
  const colours = getColours(products);
  const materials = getMaterials(products);
  const sizes = getSizes(products);
  const priceRange = getPriceRange(products);
  const isLoggedIn = !!session?.uid;

  return (
    <>
      <SiteNavbar />
      <div className="min-h-screen bg-salt">
        {/* Breadcrumb */}
        <div className="max-w-7xl mx-auto px-6 pt-24 pb-4">
          <div className="flex items-center gap-2 text-sm text-ink/40">
            <Link
              href="/"
              className="hover:text-cacao -mt-1.25 transition-colors cursor-pointer"
            >
              <Image
                src="/logo/full-name-logo-removebg-preview.png"
                alt="logo"
                width={1000}
                height={1000}
                className="w-16 h-16"
              />
            </Link>
            <span>/</span>
            <span className="text-cacao text-sm">Search</span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 mt-3">
            <div>
              <h1
                className="font-heading text-cacao"
                style={{ fontSize: "clamp(1.8rem, 4vw, 2.8rem)" }}
              >
                {query ? `Results for "${query}"` : "Search"}
              </h1>
              <p className="text-ink/40 text-sm mt-1">
                {query
                  ? `${products.length} product${products.length !== 1 ? "s" : ""} found`
                  : "Enter a search term to find products."}
              </p>
            </div>
          </div>
        </div>

        {/* Filters + Grid */}
        {query ? (
          <div className="max-w-7xl mx-auto px-6 pb-20">
            <CategoryPageClient
              products={products}
              productTypes={productTypes}
              designers={designers}
              colours={colours}
              materials={materials}
              sizes={sizes}
              priceRange={priceRange}
              isLoggedIn={isLoggedIn}
              showViewAll={false}
            />
          </div>
        ) : null}
      </div>
      <Footer />
    </>
  );
}
