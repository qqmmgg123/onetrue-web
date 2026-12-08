import LegalDoc from "../../../components/LegalDoc";
import { TERMS_SECTIONS, TERMS_TITLE } from "../../../lib/legal-content";

export const metadata = {
  title: `${TERMS_TITLE} · 醍醐`,
};

export default function TermsPage() {
  return (
    <main className="legal-page">
      <p className="legal-page-nav">
        <a href="/">返回首页</a>
      </p>
      <LegalDoc title={TERMS_TITLE} sections={TERMS_SECTIONS} />
    </main>
  );
}
