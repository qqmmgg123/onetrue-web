import { siteOrigin } from "../lib/site";

export default function robots() {
  const origin = siteOrigin() || "https://tihu.life";
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/a/"],
      disallow: ["/api/"],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
