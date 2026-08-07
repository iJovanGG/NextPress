// The public address of the site, from DOMAIN_URL. Server only: the variable has
// no NEXT_PUBLIC_ prefix.
export function siteUrl(): string | undefined {
  const configured = process.env.DOMAIN_URL?.trim();
  return configured ? configured.replace(/\/+$/, "") : undefined;
}
