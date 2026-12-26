import "./globals.css";
import { rootMetadata, resolveOrigin, siteJsonLd } from "../lib/seo";
import ImageViewerHost from "../components/ImageViewer";
import HanScriptRoot from "../components/HanScriptRoot";

export const metadata = rootMetadata();

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  const jsonLd = siteJsonLd(resolveOrigin());
  return (
    <html lang="zh-CN">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <HanScriptRoot>
          <div className="app-root">{children}</div>
          <ImageViewerHost />
        </HanScriptRoot>
      </body>
    </html>
  );
}
