function sourceHref(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

export function ContentSource({ label, url }: { label: string; url?: string | null }) {
  const href = sourceHref(url);
  return href ? <a className="underline underline-offset-2" href={href}>{label}</a> : label;
}
