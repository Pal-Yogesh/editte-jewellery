import Link from "next/link";
import { getSession } from "@/lib/session";
import SiteNavbar from "@/components/SiteNavbar";
import Footer from "@/components/Footer";
import StyleMatchClient from "./StyleMatchClient";

export const metadata = {
  title: "AI Style Match — Find jewellery for your outfit — editte",
  description: "Upload a photo of your outfit and discover jewellery that matches its colour.",
};

export default async function StyleMatchPage() {
  const session = await getSession();

  return (
    <>
      <SiteNavbar />
      <div className="min-h-screen bg-salt">
        <div className="max-w-7xl mx-auto px-6 pt-24 pb-4">
          <div className="flex items-center gap-2 text-sm text-ink/40">
            <Link href="/" className="hover:text-cacao transition-colors">Home</Link>
            <span>/</span>
            <span className="text-cacao">AI Style Match</span>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-6 pb-20">
          <StyleMatchClient isLoggedIn={!!session?.uid} />
        </div>
      </div>
      <Footer />
    </>
  );
}
