"use server";
import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { resend, FROM } from "@/lib/resend";
import { getSession } from "@/lib/session";
import { SUPPORT_EMAIL } from "@/lib/constants";
import type { ActionState } from "./auth";

const REASONS = ["general", "appointment", "story"] as const;
type Reason = (typeof REASONS)[number];

const REASON_LABEL: Record<Reason, string> = {
  general: "General enquiry",
  appointment: "Personal appointment",
  story: "Create your story",
};

const ContactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name"),
  email: z.string().trim().email("Enter a valid email"),
  phone: z.string().trim().optional(),
  message: z.string().trim().min(10, "Please add a short message (min 10 characters)"),
  reason: z.enum(REASONS),
});

/**
 * Public contact form. Saves the message to Firestore (`contactMessages`) and
 * emails the team. No login required; the uid is attached if the sender happens
 * to be signed in.
 */
export async function submitContactAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const reasonRaw = (formData.get("reason") as string) || "general";
  const parsed = ContactSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    message: formData.get("message"),
    reason: (REASONS as readonly string[]).includes(reasonRaw) ? reasonRaw : "general",
  });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const data = parsed.data;

  let uid: string | null = null;
  try {
    uid = (await getSession())?.uid ?? null;
  } catch {
    uid = null;
  }

  try {
    await adminDb.collection("contactMessages").add({
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone ?? "",
      message: data.message,
      reason: data.reason,
      reasonLabel: REASON_LABEL[data.reason],
      uid,
      status: "new",
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error("Contact message save failed:", err);
    return { message: "Something went wrong saving your message. Please try again." };
  }

  // Notify the team (best-effort — never blocks the submission).
  const admins = (process.env.ADMIN_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const to = admins.length ? admins : [SUPPORT_EMAIL];
  resend.emails
    .send({
      from: FROM,
      to,
      replyTo: data.email,
      subject: `New ${REASON_LABEL[data.reason]} — ${data.name} | editte`,
      html: `<div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;background:#f9f5f1;padding:32px 24px;color:#361515;">
        <h1 style="font-size:24px;margin:0 0 2px;">editte</h1>
        <p style="color:#888;font-size:12px;margin:0 0 24px;">New ${REASON_LABEL[data.reason]}</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;color:#555;">
          <tr><td style="padding:5px 0;color:#888;width:90px;">Name</td><td style="padding:5px 0;">${data.name}</td></tr>
          <tr><td style="padding:5px 0;color:#888;">Email</td><td style="padding:5px 0;">${data.email}</td></tr>
          <tr><td style="padding:5px 0;color:#888;">Phone</td><td style="padding:5px 0;">${data.phone || "—"}</td></tr>
          <tr><td style="padding:5px 0;color:#888;vertical-align:top;">Message</td><td style="padding:5px 0;white-space:pre-wrap;">${data.message}</td></tr>
        </table>
      </div>`,
    })
    .catch((err) => console.error("Contact email failed:", err));

  return {
    success: true,
    message: "Thank you — we've received your message and will be in touch shortly.",
  };
}
