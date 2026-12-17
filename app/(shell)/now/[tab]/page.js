import { notFound } from "next/navigation";
import { NOW_TAB_SLUGS } from "../../../../lib/shell-routes";

const LABELS = {
  today: "今日",
  not_started: "未开始",
  expired: "已过期",
  completed: "已办结",
  calendar: "日历",
};

export function generateMetadata({ params }) {
  const tab = params?.tab || "";
  if (!NOW_TAB_SLUGS.includes(tab)) return {};
  return {
    title: `当下 · ${LABELS[tab] || tab}`,
    robots: { index: false, follow: false },
  };
}

export default function NowTabPage({ params }) {
  const tab = params?.tab || "";
  if (!NOW_TAB_SLUGS.includes(tab)) notFound();
  return null;
}
