import { SITE_NAME, resolveOrigin } from "../../../lib/seo";

export const metadata = {
  title: "关于我们",
  description: "关于醍醐：珍惜时光、感悟践行、觉照共勉。",
  alternates: { canonical: `${resolveOrigin()}/about` },
  openGraph: {
    title: `关于我们 · ${SITE_NAME}`,
    url: `${resolveOrigin()}/about`,
  },
  robots: { index: true, follow: true },
};

export default function AboutPage() {
  return (
    <article className="seo-crawl">
      <h1>关于醍醐</h1>
      <p>
        醍醐帮助你珍惜时光、享受当下：通过听、读、写经典与思想生出感悟与觉悟，关照精神、生命与天地（黄历），主动写备忘与日程、去践行，保持精进清醒；并在觉照中分享感悟，与他人共勉。
      </p>
    </article>
  );
}
