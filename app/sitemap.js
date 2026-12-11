import { fetchListedArticlesServer, hasServerSupabase } from "../lib/server/supabase";
import { articleSharePath, siteOrigin } from "../lib/site";

export const revalidate = 300;

export default async function sitemap() {
  const origin = siteOrigin() || "https://tihu.life";
  const now = new Date();
  const entries = [
    {
      url: origin,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/download`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${origin}/legal/privacy`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${origin}/legal/terms`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
  if (!hasServerSupabase()) return entries;
  try {
    const articles = await fetchListedArticlesServer();
    for (const a of articles.slice(0, 500)) {
      if (!a?.id) continue;
      entries.push({
        url: `${origin}${articleSharePath(a.id)}`,
        lastModified: a.listedAt ? new Date(a.listedAt) : now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  } catch (_) {}
  return entries;
}
