import {
  fetchListedArticlesServer,
  hasServerSupabase,
  restGet,
} from "../lib/server/supabase";
import { articleSharePath, siteOrigin } from "../lib/site";
import { authorPath } from "../lib/shell-routes";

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
      url: `${origin}/explore`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.95,
    },
    {
      url: `${origin}/about`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.5,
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

  const ownerSeen = new Set();
  try {
    const articles = await fetchListedArticlesServer();
    const parentIds = [];
    for (const a of articles.slice(0, 500)) {
      if (!a?.id) continue;
      parentIds.push(a.id);
      entries.push({
        url: `${origin}${articleSharePath(a.id)}`,
        lastModified: a.listedAt ? new Date(a.listedAt) : now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
      if (a.ownerId && !ownerSeen.has(a.ownerId)) {
        ownerSeen.add(a.ownerId);
        entries.push({
          url: `${origin}${authorPath(a.ownerId)}`,
          lastModified: a.listedAt ? new Date(a.listedAt) : now,
          changeFrequency: "weekly",
          priority: 0.6,
        });
      }
    }

    // 章节：长尾主力
    if (parentIds.length) {
      const chunkSize = 80;
      for (let i = 0; i < parentIds.length; i += chunkSize) {
        const chunk = parentIds.slice(i, i + chunkSize);
        try {
          const rows = await restGet(
            `/notes?select=id,parent_uuid,updated_at&parent_uuid=in.(${chunk
              .map(encodeURIComponent)
              .join(",")})&deleted_at=is.null&kind=eq.insight&limit=5000`,
          );
          for (const r of rows || []) {
            if (!r?.id) continue;
            entries.push({
              url: `${origin}${articleSharePath(r.id)}`,
              lastModified: r.updated_at ? new Date(r.updated_at) : now,
              changeFrequency: "weekly",
              priority: 0.7,
            });
          }
        } catch (_) {
          /* 单批失败不影响整站 sitemap */
        }
      }
    }
  } catch (_) {}
  return entries;
}
