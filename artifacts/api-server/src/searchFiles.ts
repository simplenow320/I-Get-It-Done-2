// What search engines and AI tools ask for first. The phone app's own small server
// (artifacts/i-get-it-done/server/serve.js) sends the same two files. Keep them the same.
const SITE = "https://igetitdone.co";
const PAGES = ["/", "/support", "/privacy", "/terms"];

export const ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`;

export const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join("\n")}
</urlset>
`;
