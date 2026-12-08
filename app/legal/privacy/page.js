import LegalDoc from "../../../components/LegalDoc";
import { PRIVACY_SECTIONS, PRIVACY_TITLE } from "../../../lib/legal-content";

export const metadata = {
  title: `${PRIVACY_TITLE} · 醍醐`,
};

export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <p className="legal-page-nav">
        <a href="/">返回首页</a>
      </p>
      <LegalDoc title={PRIVACY_TITLE} sections={PRIVACY_SECTIONS} />
    </main>
  );
}
