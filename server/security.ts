import {
  scrypt,
  timingSafeEqual,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("hex");
export async function verifyPassword(password: string, encoded: string) {
  const [scheme, n, r, p, salt, expected] = encoded.split("$");
  if (
    scheme !== "scrypt" ||
    n !== "32768" ||
    r !== "8" ||
    p !== "3" ||
    !/^[a-f0-9]{32}$/.test(salt || "") ||
    !/^[a-f0-9]{128}$/.test(expected || "")
  )
    return false;
  const actual = await new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      Buffer.from(salt, "hex"),
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
  return timingSafeEqual(actual, Buffer.from(expected, "hex"));
}
export function csrfValue(secret: string) {
  const nonce = newToken();
  return nonce + "." + createHmac("sha256", secret).update(nonce).digest("hex");
}
export function verifyCsrf(value: string, secret: string) {
  const [nonce, mac] = value.split(".");
  if (!nonce || !mac) return false;
  const expected = createHmac("sha256", secret).update(nonce).digest("hex");
  return (
    mac.length === expected.length &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(expected))
  );
}
export function parseCookies(value = "") {
  return Object.fromEntries(
    value
      .split(";")
      .map((v) => v.trim().split("="))
      .filter((v) => v.length === 2),
  );
}
export function cookie(
  name: string,
  value: string,
  seconds: number,
  production: boolean,
  httpOnly = true,
) {
  return `${production ? "__Host-" : ""}${name}=${value}; Path=/; Max-Age=${seconds}; SameSite=Strict${httpOnly ? "; HttpOnly" : ""}${production ? "; Secure" : ""}`;
}
