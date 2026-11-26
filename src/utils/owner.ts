import { UserProfile } from "../types/auth";

export const OWNER_FIRESTORE_EMAILS = [
  "juanesteban0652@gmail.com",
  "juanesteban0625@gmail.com",
];

export function isFirestoreAdmin(user?: UserProfile | null): boolean {
  if (!user?.email) return false;
  return OWNER_FIRESTORE_EMAILS.includes(user.email.trim().toLowerCase());
}

