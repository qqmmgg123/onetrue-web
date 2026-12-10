"use client";

import { excerpt, displayTitle, formatWhen } from "../lib/format";
import { coverListUrl, mediaDisplayUrl } from "../lib/media-url";
import UserAvatar from "./UserAvatar";

export default function ArticleFeed({
  articles,
  profiles,
  selectedId,
  onSelect,
  onRemove,
  removeTitle = "移除",
  emptyText = "暂无文章",
  footTimeOf,
  /** false 时不包 explore-column（外层已居中时用） */
  wrapColumn = true,
}) {
  const empty = <div className="empty">{emptyText}</div>;
  if (!articles?.length) {
    return wrapColumn ? (
      <div className="explore-column">{empty}</div>
    ) : (
      empty
    );
  }
  const grid = (
    <div className="feed-grid">
      {articles.map((a) => {
        const author = profiles?.[a.ownerId];
        const title = displayTitle(a.title, a.body);
        const coverRaw = String(a.coverUrl || a.coverThumbUrl || "").trim();
        const coverSrc = coverRaw
          ? a.coverThumbUrl && !a.coverUrl
            ? mediaDisplayUrl(a.coverThumbUrl)
            : coverListUrl(a.coverUrl || a.coverThumbUrl)
          : "";
        const footTime = footTimeOf?.(a) || a.listedAt;
        return (
          <div
            key={a.id}
            className={`feed-card ${selectedId === a.id ? "active" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => onSelect?.(a)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect?.(a);
              }
            }}
          >
            <div className={`cover${coverSrc ? " has-image" : ""}`}>
              {coverSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverSrc}
                  alt=""
                  className="cover-img"
                  onError={(e) => {
                    const full = String(a.coverUrl || "").trim();
                    if (full && !e.currentTarget.dataset.fallback) {
                      e.currentTarget.dataset.fallback = "1";
                      e.currentTarget.src = mediaDisplayUrl(full);
                      return;
                    }
                    e.currentTarget.style.display = "none";
                    e.currentTarget.parentElement?.classList.remove("has-image");
                  }}
                />
              ) : null}
              {a.city ? (
                <span className="cover-city">{a.city}</span>
              ) : null}
              {onRemove ? (
                <button
                  type="button"
                  className="feed-remove"
                  title={removeTitle}
                  aria-label={removeTitle}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(a);
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
            <div className="body">
              <div className="card-title">{title}</div>
              <div className="card-excerpt">{excerpt(a.body, 80)}</div>
              <div className="card-foot">
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <UserAvatar size="sm" profile={author} />
                  {author?.displayName || "作者"}
                </span>
                <span>
                  ♥ {a.recommendCount || 0}
                  {footTime ? ` · ${formatWhen(footTime)}` : ""}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
  return wrapColumn ? (
    <div className="explore-column">{grid}</div>
  ) : (
    grid
  );
}
