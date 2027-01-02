import { origin } from "./http";

// Only these booleans may cross the server/client boundary.
export function providers() {
  try {
    origin();
  } catch {
    return { google: false, email: false };
  }
  const mail = URL.parse(process.env.MERCHANT_MAIL_URL ?? "");
  return {
    google: Boolean(process.env.MERCHANT_GOOGLE_ID?.trim() && process.env.MERCHANT_GOOGLE_SECRET?.trim()),
    email: Boolean(mail && mail.protocol === "https:" && !mail.username && !mail.password &&
      !mail.hash && !mail.search && process.env.MERCHANT_MAIL_KEY?.trim()),
  };
}
