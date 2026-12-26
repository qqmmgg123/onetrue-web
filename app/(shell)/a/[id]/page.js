import { notFound } from "next/navigation";
import { ShellBootSeed } from "../../../../components/ShellBoot";
import {
  fetchArticleByIdServer,
  fetchProfileServer,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { displayTitle, excerpt } from "../../../../lib/format";
import { bodyToStaticHtml } from "../../../../lib/quill-html";
import { articleSharePath, siteOrigin } from "../../../../lib/site";
import { authorPath } from "../../../../lib/shell-routes";

/** EdgeOne Makers / Node：ISR，兼顾 SEO 与新鲜度 */
export const revalidate = 120;
export const runtime = "nodejs";

async function loadArticle(id) {
  if (!id || !hasServerSupabase()) return null;
  try {
    return await fetchArticleByIdServer(id);
  } catch (_) {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const id = params?.id || "";
  const origin = siteOrigin();
  const article = await loadArticle(id);
  const bare = article
    ? displayTitle(article.title, article.body, "文章", article.format)
    : "文章";
  const titleWithBrand = `${bare} · 醍醐`;
  const description = article
    ? excerpt(article.body, 120) || "在醍醐觉照这篇文章"
    : "在醍醐觉照这篇文章";
  const url = origin ? `${origin}${articleSharePath(id)}` : undefined;
  return {
    title: { absolute: titleWithBrand },
    description,
    alternates: url ? { canonical: url } : undefined,
    openGraph: {
      title: titleWithBrand,
      description,
      url,
      type: "article",
      siteName: "醍醐",
    },
    twitter: {
      card: "summary",
      title: titleWithBrand,
      description,
    },
  };
}

export default async function ArticleSharePage({ params }) {
  const id = params?.id || "";
  if (!id) notFound();

  const article = await loadArticle(id);
  if (!article) notFound();

  let authorName = "";
  try {
    if (article.ownerId) {
      const p = await fetchProfileServer(article.ownerId);
      authorName = p?.displayName || "";
    }
  } catch (_) {}

  const title = displayTitle(
    article.title,
    article.body,
    "无标题文章",
    article.format,
  );
  const bodyHtml = bodyToStaticHtml(article.body, article.format);
  const origin = siteOrigin();
  const url = origin ? `${origin}${articleSharePath(id)}` : articleSharePath(id);
  const authorHref = article.ownerId ? authorPath(article.ownerId) : "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description: excerpt(article.body, 160),
    datePublished: article.listedAt || undefined,
    author: authorName
      ? { "@type": "Person", name: authorName, url: authorHref ? `${origin || ""}${authorHref}` : undefined }
      : undefined,
    mainEntityOfPage: url,
    isPartOf: { "@type": "WebSite", name: "醍醐", url: origin || undefined },
  };

  const chapters = Array.isArray(article.chapters) ? article.chapters : [];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* 可见 SSR 正文：无 JS / 爬虫可读；有壳层时由 AppShell 盖住 */}
      <article className="seo-article">
        <h1 data-hans={article.bodyHant ? "" : undefined}>{title}</h1>
        {authorName ? (
          <p className="seo-author">
            {authorHref ? <a href={authorHref}>{authorName}</a> : authorName}
          </p>
        ) : null}
        <div
          className="seo-body quill-body-view"
          data-hans={article.bodyHant ? "" : undefined}
          dangerouslySetInnerHTML={{ __html: bodyHtml || "<p></p>" }}
        />
        {chapters.length ? (
          <nav className="seo-toc" aria-label="目录">
            <h2>目录</h2>
            <ol>
              {chapters.map((c, i) => (
                <li key={c.id}>
                  <a href={articleSharePath(c.id)} data-hans={c.titleHant ? "" : undefined}>
                    {i + 1}. {c.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
      </article>
      <ShellBootSeed articleId={id} initialArticle={article} />
    </>
  );
}
