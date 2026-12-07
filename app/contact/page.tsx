import SiteNavbar from "@/components/SiteNavbar";
import Footer from "@/components/Footer";
import ContactForm from "./ContactForm";
import { SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/constants";

export const metadata = {
  title: "Contact — editte",
  description:
    "Get in touch with editte — book a personal styling appointment, start a custom piece, or ask us anything.",
};

type Reason = "general" | "appointment" | "story";

const COPY: Record<Reason, { eyebrow: string; title: string; sub: string }> = {
  general: {
    eyebrow: "We'd love to hear from you",
    title: "Contact us",
    sub: "Questions about an order, a product, or anything else — send us a note and we'll get back to you.",
  },
  appointment: {
    eyebrow: "Personal styling",
    title: "Book a personal appointment",
    sub: "Our style consultants will help you find pieces that reflect confidence, elegance, and timeless craftsmanship. Tell us when suits you.",
  },
  story: {
    eyebrow: "",
    title: "Create your story",
    sub: "Every piece holds a memory, a dream, or a moment. Share your idea and we'll help you craft jewellery that tells your story.",
  },
};

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  const key: Reason = reason === "appointment" || reason === "story" ? reason : "general";
  const copy = COPY[key];

  return (
    <>
      <SiteNavbar />
      <main className="min-h-screen bg-salt">
        <div className="max-w-5xl mx-auto px-6 pt-28 pb-16">
          {/* Heading */}
          <div className="text-center mb-10">
            <p className="text-[11px] uppercase tracking-[0.25em] text-sage mb-3">{copy.eyebrow}</p>
            <h1 className="font-heading text-cacao text-4xl md:text-5xl">{copy.title}</h1>
            <p className="text-ink/50 text-sm md:text-base mt-4 max-w-xl mx-auto leading-relaxed">{copy.sub}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-8 items-start">
            {/* Reach us */}
            <div className="bg-white rounded-2xl border border-ink/10 shadow-sm p-6 md:p-8 flex flex-col gap-6">
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-ink/50 mb-1.5">Email</p>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-cacao hover:text-sage transition-colors text-sm">
                  {SUPPORT_EMAIL}
                </a>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-ink/50 mb-1.5">Phone</p>
                <a href={`tel:${SUPPORT_PHONE.replace(/\s/g, "")}`} className="text-cacao hover:text-sage transition-colors text-sm font-numeric">
                  {SUPPORT_PHONE}
                </a>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.12em] text-ink/50 mb-1.5">Hours</p>
                <p className="text-ink/60 text-sm">Mon–Sat, 10:00 AM – 7:00 PM IST</p>
              </div>
              <p className="text-xs text-ink/40 leading-relaxed border-t border-ink/10 pt-5">
                Prefer to write? Use the form and we&apos;ll reply to your email. For order-specific help,
                you can also raise a ticket from your dashboard.
              </p>
            </div>

            {/* Form */}
            <ContactForm reason={key} />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
