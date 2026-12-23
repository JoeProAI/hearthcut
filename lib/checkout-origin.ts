export function checkoutOrigin(local: string, key: string, env: Record<string, string | undefined> = process.env) {
  if (env.VERCEL_ENV === "preview") {
    const host = env.VERCEL_URL;
    if (!key.startsWith("sk_test_") || !host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host)) return null;
    return "https://" + host;
  }
  return env.NODE_ENV === "production" || env.VERCEL_ENV === "production" ? "https://studio.dollargif.com" : local;
}

export function stripeCheckoutBody(params: URLSearchParams, successUrl: string) {
  const encoded = encodeURIComponent(successUrl).replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
  return `${params.toString()}&success_url=${encoded}`;
}
