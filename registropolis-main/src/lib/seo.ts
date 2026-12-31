const JSON_LD_SCRIPT_ID = 'buzzer-dynamic-jsonld';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertCanonical(url: string): void {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

export function applyPageSeo(options: {
  title: string;
  description: string;
  image?: string;
  jsonLd?: Record<string, unknown> | null;
}): void {
  const safeTitle = options.title.trim().slice(0, 70) || 'Buzzer – Local Marketplace, Jobs, Homes & Community';
  const safeDesc = options.description.trim().slice(0, 160) || 'Discover local marketplace deals, jobs, homes, services, transport, and community events on Buzzer.';
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;

  document.title = safeTitle;
  upsertMeta('name', 'description', safeDesc);
  upsertMeta('property', 'og:title', safeTitle);
  upsertMeta('property', 'og:description', safeDesc);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:title', safeTitle);
  upsertMeta('name', 'twitter:description', safeDesc);
  if (options.image && (options.image.startsWith('https://') || options.image.startsWith('http://') || (options.image.startsWith('/') && !options.image.startsWith('//')))) {
    upsertMeta('property', 'og:image', options.image);
    upsertMeta('name', 'twitter:image', options.image);
  }
  upsertCanonical(canonicalUrl);

  const existingScript = document.getElementById(JSON_LD_SCRIPT_ID);
  if (options.jsonLd) {
    const script = existingScript ?? document.createElement('script');
    script.id = JSON_LD_SCRIPT_ID;
    script.setAttribute('type', 'application/ld+json');
    script.textContent = JSON.stringify(options.jsonLd);
    if (!existingScript) document.head.appendChild(script);
  } else if (existingScript) {
    existingScript.remove();
  }
}

export function clearDynamicJsonLd(): void {
  document.getElementById(JSON_LD_SCRIPT_ID)?.remove();
}
