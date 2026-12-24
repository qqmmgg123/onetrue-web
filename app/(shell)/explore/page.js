import { SITE_NAME } from "../../../lib/seo";
import { resolveOrigin } from "../../../lib/seo";

export const metadata = {
  title: "觉照",
  description: "在醍醐觉照里阅读与分享文章，听读写经典，与他人共勉。",
  alternates: { canonical: `${resolveOrigin()}/explore` },
  openGraph: {
    title: `觉照 · ${SITE_NAME}`,
    description: "在醍醐觉照里阅读与分享文章，听读写经典，与他人共勉。",
    url: `${resolveOrigin()}/explore`,
  },
  robots: { index: true, follow: true },
};

export default function ExplorePage() {
  return (
    <article className="seo-crawl">
      <h1>觉照 · 推荐</h1>
      <p>在醍醐觉照中阅读他人分享的文章，听读写经典，一起精进共勉。</p>
      <p>
        <a href="/explore">浏览推荐文章</a>
      </p>
    </article>
  );
}
