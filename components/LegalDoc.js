"use client";

/** 协议正文展示 */
export default function LegalDoc({ title, sections }) {
  return (
    <article className="panel legal-doc">
      <h2>{title}</h2>
      <p className="hint">请仔细阅读。继续使用醍醐即视为知悉相关约定。</p>
      {(sections || []).map((s) => (
        <section key={s.h} className="legal-section">
          <h3>{s.h}</h3>
          <p>{s.p}</p>
        </section>
      ))}
    </article>
  );
}
