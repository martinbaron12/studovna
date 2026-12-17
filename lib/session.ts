/**
 * Přihlášení jedním heslem (APP_PASSWORD). Session = podepsaná expirace v cookie.
 * Používá jen Web Crypto, takže to jde volat z proxy i ze serverových akcí.
 */
export const SESSION_COOKIE = "studovna_session";
export const SESSION_DAYS = 90;

export function authEnabled() {
  return Boolean(process.env.APP_PASSWORD);
}

/** Na produkci bez nastaveného hesla appku zamkneme – jinak by kdokoli utrácel AI kredit. */
export function authMisconfigured() {
  return !authEnabled() && process.env.NODE_ENV === "production";
}

function secret() {
  return (process.env.SESSION_SECRET || "") + "|" + (process.env.APP_PASSWORD || "");
}

async function hmac(data: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function createSessionValue() {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  return `${exp}.${await hmac(String(exp))}`;
}

export async function verifySessionValue(value: string | undefined) {
  if (!authEnabled()) return !authMisconfigured();
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = await hmac(exp);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export async function checkPassword(input: string) {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return false;
  // porovnání přes HMAC – konstantní čas bez ohledu na délku
  return (await hmac("pw:" + input)) === (await hmac("pw:" + pw));
}
