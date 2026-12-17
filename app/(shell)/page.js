import { HOME_CRAWL_HTML } from "../../lib/seo";

export default function HomePage() {
  const crawl = HOME_CRAWL_HTML;
  return (
    <article className="seo-crawl">
      <h1>{crawl.heading}</h1>
      {crawl.paragraphs.map((p) => (
        <p key={p.slice(0, 24)}>{p}</p>
      ))}
      <p>
        <a href={crawl.downloadHref}>{crawl.downloadLabel}</a>
      </p>
    </article>
  );
}
