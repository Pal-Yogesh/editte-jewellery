"use client";
import { useActionState } from "react";
import { submitContactAction } from "@/app/actions/contact";

type Reason = "general" | "appointment" | "story";

const PLACEHOLDER: Record<Reason, string> = {
  general: "How can we help you?",
  appointment: "Tell us what you're looking for and your preferred day / time for the appointment.",
  story: "Tell us about the piece you'd like to create — the occasion, style, or story behind it.",
};

function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="text-xs text-rose mt-1">{errors[0]}</p>;
}

export default function ContactForm({ reason }: { reason: Reason }) {
  const [state, action, pending] = useActionState(submitContactAction, undefined);

  if (state?.success) {
    return (
      <div className="bg-sage/10 border border-sage/30 rounded-xl px-6 py-10 text-center">
        <p className="text-3xl mb-3">✦</p>
        <p className="font-heading text-cacao text-lg">Message sent</p>
        <p className="text-ink/50 text-sm mt-2">{state.message}</p>
      </div>
    );
  }

  const inputCls =
    "w-full border border-ink/15 rounded-lg px-4 py-3 text-sm text-ink/80 bg-white outline-none focus:border-sage transition-colors";
  const labelCls = "text-[11px] uppercase tracking-[0.12em] text-ink/50 mb-1.5 block";

  return (
    <form action={action} className="flex flex-col gap-5 bg-white rounded-2xl border border-ink/10 shadow-sm p-6 md:p-8">
      <input type="hidden" name="reason" value={reason} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className={labelCls} htmlFor="name">Name</label>
          <input id="name" name="name" type="text" required placeholder="Your name" className={inputCls} />
          <FieldError errors={state?.errors?.name} />
        </div>
        <div>
          <label className={labelCls} htmlFor="phone">Phone (optional)</label>
          <input id="phone" name="phone" type="tel" placeholder="+91 …" className={inputCls} />
          <FieldError errors={state?.errors?.phone} />
        </div>
      </div>

      <div>
        <label className={labelCls} htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required placeholder="you@example.com" className={inputCls} />
        <FieldError errors={state?.errors?.email} />
      </div>

      <div>
        <label className={labelCls} htmlFor="message">Message</label>
        <textarea
          id="message"
          name="message"
          required
          rows={5}
          placeholder={PLACEHOLDER[reason]}
          className={`${inputCls} resize-none`}
        />
        <FieldError errors={state?.errors?.message} />
      </div>

      {state?.message && !state.success && (
        <p className="text-sm text-rose bg-rose/10 px-4 py-3 rounded-lg">{state.message}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="self-start bg-cacao text-white text-xs tracking-[0.18em] uppercase px-8 py-3.5 hover:bg-sage hover:text-cacao transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
