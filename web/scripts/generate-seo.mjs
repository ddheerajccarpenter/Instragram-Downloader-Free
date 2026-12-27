import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');

const rawSiteUrl = (process.env.VITE_SITE_URL || 'https://instragramdownloaderfree.pages.dev').trim();
const siteUrl = rawSiteUrl.replace(/\/+$/, '');
const today = new Date().toISOString().slice(0, 10);

const publicRoutes = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/downloader', priority: '0.9', changefreq: 'weekly' },
  { path: '/about', priority: '0.6', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.4', changefreq: 'yearly' },
  { path: '/terms', priority: '0.4', changefreq: 'yearly' },
  { path: '/contact', priority: '0.5', changefreq: 'yearly' },
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${publicRoutes
  .map(
    (r) => `  <url>
    <loc>${siteUrl}${r.path}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;

// Intentionally does NOT mention the hidden admin path (protected by auth + noindex meta).
const robotsTxt = `User-agent: *
Allow: /
Allow: /downloader
Allow: /about
Allow: /privacy
Allow: /terms
Allow: /contact
Disallow: /history
Disallow: /saved
Disallow: /settings
Disallow: /login
Disallow: /400
Disallow: /403
Disallow: /404
Disallow: /429
Disallow: /500
Disallow: /503
Disallow: /505

Sitemap: ${siteUrl}/sitemap.xml
`;

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemapXml, 'utf8');
fs.writeFileSync(path.join(publicDir, 'robots.txt'), robotsTxt, 'utf8');
console.log(`Generated sitemap.xml and robots.txt for ${siteUrl}`);
