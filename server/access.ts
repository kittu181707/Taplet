import { createHmac, timingSafeEqual } from "node:crypto";

export function deployed() {
  return (
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

export function trustedOrigin(host: string | null, origin: string | null) {
  if (!host) return false;
  if (!deployed())
    return (
      /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
      origin === "http://" + host
    );
  return (
    origin === "https://" + host &&
    [
      process.env.VERCEL_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
      process.env.VERCEL_BRANCH_URL,
    ].includes(host)
  );
}
export function deploymentSecret() {
  const key = process.env.DEPLOYMENT_SECRET;
  if (!key || key.length < 32) throw Error("Missing deployment secret");
  return key;
}
export function judgePass() {
  return createHmac("sha256", deploymentSecret())
    .update("judge-v1/" + process.env.VERCEL_ENV)
    .digest("base64url");
}
export function hasAccess(pass?: string) {
  if (!deployed()) return true;
  if (!pass) return false;
  const expected = Buffer.from(judgePass());
  const actual = Buffer.from(pass);
  return actual.length === expected.length && timingSafeEqual(expected, actual);
}
