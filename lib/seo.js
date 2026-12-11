import { appDownloadUrl, siteOrigin } from "./site";

export const SITE_NAME = "醍醐";

/** 默认标题：品牌 + 可搜意图 */
export const DEFAULT_TITLE = "醍醐｜听读写经典，感悟践行，珍惜时光";

/**
 * 站点默认描述（搜索摘要 / OG）。
 * 对齐产品意义：珍惜时光、经典听读写、感悟觉悟、黄历天地、践行精进、觉照共勉。
 */
export const DEFAULT_DESCRIPTION =
  "醍醐帮助你珍惜时光、享受当下：通过听、读、写经典与思想生出感悟与觉悟，关照精神、生命与天地（黄历），主动写备忘与日程、去践行，保持精进清醒；并在觉照中分享感悟，与他人共勉。";

export const DEFAULT_KEYWORDS = [
  "醍醐",
  "践行",
  "感悟",
  "觉照",
  "经典",
  "抄写",
  "黄历",
  "精进",
  "珍惜时光",
  "日程",
  "备忘",
];

/** 爬虫可读的首页短文（与 App 能力：当下 · 觉照 · 记持 · 念池 对齐） */
export const HOME_CRAWL_HTML = {
  heading: "醍醐｜珍惜时光，感悟践行，觉照共勉",
  paragraphs: [
    "醍醐的目的，是让人们珍惜时光、享受当下、珍惜眼前：通过听、读、写经典著作与思想，得出感悟与觉悟，主动关照精神、生命、天地（黄历）以及人与自然的关系。",
    "在当下安排生活与时令，在记持中写备忘、日程与提醒并去践行，在念池里沉淀念头，时刻保持精进与清醒，让自己安定、提升。",
    "在觉照中分享感悟，与他人一起提升共勉——让每个人的念头思绪都如醍醐一般闪亮、清凉、清净、清醒。",
  ],
  downloadLabel: "下载醍醐 App",
  downloadHref: "/download",
};

export function resolveOrigin() {
  return (siteOrigin() || "https://tihu.life").replace(/\/+$/, "");
}

export function siteJsonLd(origin = resolveOrigin()) {
  const download = `${origin}/download`;
  const apk = appDownloadUrl();
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: origin,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "zh-CN",
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      applicationCategory: "LifestyleApplication",
      operatingSystem: "Android",
      description: DEFAULT_DESCRIPTION,
      url: origin,
      downloadUrl: apk || download,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "CNY",
      },
    },
  ];
}

export function rootMetadata() {
  const origin = resolveOrigin();
  return {
    metadataBase: new URL(`${origin}/`),
    title: {
      default: DEFAULT_TITLE,
      template: `%s · ${SITE_NAME}`,
    },
    description: DEFAULT_DESCRIPTION,
    keywords: DEFAULT_KEYWORDS,
    icons: {
      icon: [{ url: "/app_icon.png", type: "image/png" }],
      apple: [{ url: "/app_icon.png", type: "image/png" }],
      shortcut: "/app_icon.png",
    },
    alternates: {
      canonical: origin,
    },
    openGraph: {
      type: "website",
      locale: "zh_CN",
      url: origin,
      siteName: SITE_NAME,
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      images: [{ url: "/app_icon.png" }],
    },
    twitter: {
      card: "summary",
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      images: ["/app_icon.png"],
    },
  };
}

export function downloadPageMetadata() {
  const origin = resolveOrigin();
  const url = `${origin}/download`;
  const title = "下载醍醐 App";
  const titleWithBrand = `${title} · ${SITE_NAME}`;
  const description =
    "下载醍醐 Android 客户端：听读写经典、写感悟与践行、关照黄历与天地时令，在觉照中与他人共勉。Web 与 App 数据互通。";
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "zh_CN",
      url,
      siteName: SITE_NAME,
      title: titleWithBrand,
      description,
    },
    twitter: {
      card: "summary",
      title: titleWithBrand,
      description,
    },
  };
}

/** 下载页「关于醍醐」默认段（无 changelog 时展示） */
export const DOWNLOAD_ABOUT_TEXT =
  "醍醐助你珍惜时光、享受当下：听读写经典生出感悟，关照精神、生命与天地（黄历），写备忘与日程并去践行，保持精进清醒；在觉照中分享感悟，与他人共勉。Web 与 App 数据互通。";
