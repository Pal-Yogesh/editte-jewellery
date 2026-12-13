"use client";
import Link from "next/link";

const LINKS = [
  { label: "Women", href: "/category/women" },
  { label: "Men", href: "/category/men" },
  { label: "Brands", href: "/designer" },
  { label: "Style Match", href: "/style-match" },
];

export default function SubNavBar() {
  return (
    <nav className="w-full bg-sage">
      <div className="max-w-6xl mx-auto flex items-center justify-center">
        {LINKS.map((link) => (
          <Link
            key={link.label}
            href={link.href}
            className="flex-1 text-center py-3 text-white text-xs sm:text-lg tracking-[0.18em] uppercase transition-all duration-300 border-b-2 border-transparent hover:bg-cacao hover:text-white hover:border-sage font-bold"
          >
            {link.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
