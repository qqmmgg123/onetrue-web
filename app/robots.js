import { siteOrigin } from "../lib/site";

export default function robots() {
  const origin = siteOrigin() || "https://tihu.life";
  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/explore",
        "/about",
        "/a/",
        "/u/",
        "/download",
        "/legal/",
      ],
      disallow: [
        "/api/",
        "/now",
        "/notes",
        "/login",
        "/register",
        "/settings",
        "/feedback",
        "/report",
        "/explore/follow",
        "/explore/reads",
        "/explore/fav",
        "/explore/mine",
        "/explore/inbox",
      ],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
