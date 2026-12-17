import { notFound } from "next/navigation";
import { ShellBootSeed } from "../../../../components/ShellBoot";
import {
  fetchListedArticlesServer,
  fetchProfileServer,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { displayTitle, excerpt } from "../../../../lib/format";
import { SITE_NAME, resolveOrigin } from "../../../../lib/seo";
import { articleSharePath } from "../../../../lib/site";
import { authorPath } from "../../../../lib/shell-routes";

export const revalidate = 300;
export const runtime = "nodejs";

async function loadAuthor(id) {
  if (!id || !hasServerSupabase()) return { profile: null, articles: [] };
  try {
    const [profile, articles] = await Promise.all([
      fetchProfileServer(id),
      fetchListedArticlesServer({ ownerId: id }),
    ]);
    return { profile, articles: articles || [] };
  } catch (_) {
    return { profile: null, articles: [] };
  }
}

export async function generateMetadata({ params }) {
  const id = params?.id || "";
  const { profile } = await loadAuthor(id);
  const name = profile?.displayName || "作者";
  const titleWithBrand = `${name} · ${SITE_NAME}`;
  const description = `${name}在醍醐分享的感悟与践行。`;
  const origin = resolveOrigin();
  const url = `${origin}${authorPath(id)}`;
  return {
    title: { absolute: titleWithBrand },
    description,
    alternates: { canonical: url },
    openGraph: {
      title: titleWithBrand,
      description,
      url,
      type: "profile",
      siteName: SITE_NAME,
    },
    robots: { index: true, follow: true },
  };
}

export default async function AuthorPage({ params }) {
  const id = params?.id || "";
  if (!id) notFound();
  const { profile, articles } = await loadAuthor(id);
  if (!profile && !articles.length) notFound();

  const name = profile?.displayName || "作者";
  const origin = resolveOrigin();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    name,
    url: `${origin}${authorPath(id)}`,
    mainEntity: {
      "@type": "Person",
      name,
      url: `${origin}${authorPath(id)}`,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <article className="seo-article">
        <h1>{name}</h1>
        <p>{articles.length} 篇感悟</p>
        <ul>
          {articles.slice(0, 50).map((a) => (
            <li key={a.id}>
              <a href={articleSharePath(a.id)}>
                {displayTitle(a.title, a.body, "感悟", a.format)}
              </a>
              <span> — {excerpt(a.body, 80)}</span>
            </li>
          ))}
        </ul>
      </article>
      <ShellBootSeed
        authorId={id}
        initialAuthorProfile={
          profile || { id, displayName: name, avatarUrl: "" }
        }
        initialAuthorArticles={articles}
      />
    </>
  );
}
