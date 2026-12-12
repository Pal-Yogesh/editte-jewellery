import { db } from "@/lib/firebase-admin";

const ADMIN_COLLECTION = "admin_credentials";

/** Emails of every admin account (the same list the vendor-submission alert uses). */
export async function getAdminEmails(): Promise<string[]> {
  const snapshot = await db.collection(ADMIN_COLLECTION).get();
  const emails = new Set<string>();
  snapshot.forEach((doc) => {
    const email = (doc.data().email as string | undefined)?.trim();
    if (email) emails.add(email.toLowerCase());
  });
  return [...emails];
}

/** Runs an admin notification without ever failing the vendor's request. */
export async function notifyAdmins(
  send: (adminEmails: string[]) => Promise<void>,
  label: string
): Promise<void> {
  try {
    const adminEmails = await getAdminEmails();
    if (adminEmails.length === 0) {
      console.warn(`[admin-notify] ${label}: no admin emails found in ${ADMIN_COLLECTION}`);
      return;
    }
    await send(adminEmails);
  } catch (err) {
    console.error(`[admin-notify] ${label} failed:`, err);
  }
}
