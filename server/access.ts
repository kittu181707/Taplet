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
