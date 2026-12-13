"use client";
import Link from "next/link";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/constants";

// Only links to pages that exist.
const COLLECTIONS = [
  { label: "New Arrivals", href: "/category/new-in-new-arrivals" },
  { label: "Everyday Luxe", href: "/category/occasions-everyday" },
  { label: "Women's Jewellery", href: "/category/women-jewellery" },
  { label: "Men's Jewellery", href: "/category/men-jewellery" },
  { label: "Sale", href: "/category/sale" },
];
const QUICK_LINKS = [
  { label: "About Us", href: "/about" },
  { label: "Our Designers", href: "/designer" },
  { label: "AI Style Match", href: "/style-match" },
  { label: "All Products", href: "/category/all" },
  { label: "Contact Us", href: "/contact" },
];

export default function Footer() {
  return (
    <footer className="relative overflow-hidden">
      <img
        src="/images/footer.jpg"
        alt=""
        aria-hidden
        className="absolute inset-0 w-full h-[100vh] "
      />

      {/* Gradient tint: white at top → dark at bottom */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.85) 20%, rgba(255,255,255,0.5) 40%, rgba(30,15,10,0.6) 60%, rgba(20,10,5,0.85) 80%, rgba(10,5,2,0.95) 100%)",
        }}
      />

      <div className="relative z-10">
        {/* Logo centered */}
        <div className="text-center">
          <img
            src="/logo/full-name-logo-removebg-preview.png"
            alt="editte logo"
            className="mx-auto h-16 md:h-40 object-contain"
          />
        </div>

        {/* Columns */}
        <div className=" px-12 pb-8 grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-10">
          {/* Brand blurb */}
          <div>
            <p className="text-white text-sm leading-relaxed max-w-[280px] mt-12">
              Style should feel like your own.Editte brings together jewelry,
              accessories and lifestyle pieces from distinctive brands,
              thoughtfully curated for every side of your style, from every day
              to occasion, subtle to statement.
            </p>
          </div>

          {/* Collections */}
          <div>
            <p className="font-heading text-cacao text-xl mb-3">Collections</p>
            <ul className="flex flex-col gap-1.5">
              {COLLECTIONS.map((l) => (
                <li key={l.label}>
                  <Link
                    href={l.href}
                    className="text-white text-sm hover:text-sand hover:underline underline-offset-4 transition-colors"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Quick Links */}
          <div>
            <p className="font-heading text-cacao text-xl mb-3">Quick Links</p>
            <ul className="flex flex-col gap-1.5">
              {QUICK_LINKS.map((l) => (
                <li key={l.label}>
                  <Link
                    href={l.href}
                    className="text-white text-sm hover:text-sand hover:underline underline-offset-4 transition-colors"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <p className="font-heading text-cacao text-xl mb-3">Contact</p>
            <ul className="flex flex-col gap-1.5 text-white text-sm">
              <li>Brand Studio India</li>
              <li>
                <a href={`tel:${SUPPORT_PHONE.replace(/\s/g, "")}`} className="hover:text-sand hover:underline underline-offset-4 transition-colors">
                  {SUPPORT_PHONE}
                </a>
              </li>
              <li>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-sand hover:underline underline-offset-4 transition-colors">
                  {SUPPORT_EMAIL}
                </a>
              </li>
              <li>
                <Link href="/contact" className="hover:text-sand hover:underline underline-offset-4 transition-colors">
                  Send us a message →
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className=" px-12 py-5 border-t border-white flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-salt/80 text-sm">@ Copyright 2026 . editte</p>
          <div className="flex items-center gap-5">
            <Link
              href="/cookie-policy"
              className="text-salt/80 text-sm hover:text-salt transition-colors"
            >
              Cookie Policy
            </Link>
            <Link
              href="/privacy-policy"
              className="text-salt/80 text-sm hover:text-salt transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href="/term-condition"
              className="text-salt/80 text-sm hover:text-salt transition-colors"
            >
              Terms & Conditions
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
