import { useEffect } from 'react';
import { PAGE_SEO, resolveCanonicalUrl, type SeoRouteKey } from '../lib/seo';

type SeoProps = {
  route: SeoRouteKey;
  titleOverride?: string;
  descriptionOverride?: string;
  jsonLdOverride?: Record<string, unknown>;
};

function upsertMeta(selector: string, attrs: Record<string, string>) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

/**
 * Lightweight route-level SEO head manager (zero runtime bloat).
 * Updates document title, description, robots, canonical URL, OG/Twitter tags, and JSON-LD.
 */
export function Seo({ route, titleOverride, descriptionOverride, jsonLdOverride }: SeoProps) {
  useEffect(() => {
    const cfg = PAGE_SEO[route];
    const title = titleOverride ?? cfg.title;
    const description = descriptionOverride ?? cfg.description;
    const canonical = resolveCanonicalUrl(cfg.path);
    const ogImage = resolveCanonicalUrl('/og-image.svg');

    document.title = title;

    upsertMeta('meta[name="description"]', { name: 'description', content: description });
    upsertMeta('meta[name="robots"]', { name: 'robots', content: cfg.robots });

    if (cfg.keywords) {
      upsertMeta('meta[name="keywords"]', { name: 'keywords', content: cfg.keywords });
    } else {
      document.head.querySelector('meta[name="keywords"]')?.remove();
    }

    upsertLink('canonical', canonical);

    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: title });
    upsertMeta('meta[property="og:description"]', { property: 'og:description', content: description });
    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: cfg.ogType ?? 'website' });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonical });
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: 'InstaVault' });
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: ogImage });

    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: title });
    upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: description });
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: ogImage });

    const schema = jsonLdOverride ?? cfg.jsonLd;
    const existingJsonLd = document.head.querySelector<HTMLScriptElement>('script[data-seo-jsonld="true"]');
    if (schema) {
      const script = existingJsonLd ?? document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-seo-jsonld', 'true');
      script.textContent = JSON.stringify(schema);
      if (!existingJsonLd) document.head.appendChild(script);
    } else {
      existingJsonLd?.remove();
    }
  }, [route, titleOverride, descriptionOverride, jsonLdOverride]);

  return null;
}
