import "./globals.css";
import { rootMetadata, resolveOrigin, siteJsonLd } from "../lib/seo";
import ImageViewerHost from "../components/ImageViewer";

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
        <div className="app-root">{children}</div>
        <ImageViewerHost />
      </body>
    </html>
  );
}
