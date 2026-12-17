import { notFound } from "next/navigation";
import { EXPLORE_TAB_SLUGS } from "../../../../lib/shell-routes";

const LABELS = {
  follow: "留意",
  reads: "近期",
  fav: "收藏",
  mine: "我的",
  inbox: "留言",
};

export function generateMetadata({ params }) {
  const tab = params?.tab || "";
  if (!EXPLORE_TAB_SLUGS.includes(tab)) return {};
  return {
    title: `觉照 · ${LABELS[tab] || tab}`,
    robots: { index: false, follow: false },
  };
}

export default function ExploreTabPage({ params }) {
  const tab = params?.tab || "";
  if (!EXPLORE_TAB_SLUGS.includes(tab)) notFound();
  return null;
}
