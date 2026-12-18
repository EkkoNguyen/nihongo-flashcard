/** Redirect local aliases only to the explicitly configured local development origin. */
export function canonicalLocalUrl(
  host: string | undefined,
  path: string,
  configuredOrigin: string,
): string | undefined {
  if (!host || !path.startsWith("/") || path.startsWith("//")) return;
  try {
    const requested = new URL(path, `http://${host}`);
    const configured = new URL(configuredOrigin);
    const aliases = new Set(["localhost", "127.0.0.1"]);
    const parts = configured.hostname.split(".").map(Number);
    const privateIpv4 =
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(configured.hostname) &&
      parts.every((part) => part >= 0 && part <= 255) &&
      (parts[0] === 10 ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168));
    if (
      configured.protocol !== "http:" ||
      requested.origin === configured.origin ||
      !aliases.has(requested.hostname) ||
      (!aliases.has(configured.hostname) && !privateIpv4) ||
      requested.port !== configured.port ||
      configured.pathname !== "/" ||
      configured.search ||
      configured.hash
    )
      return;
    return `${configured.origin}${requested.pathname}${requested.search}`;
  } catch {
    return;
  }
}
