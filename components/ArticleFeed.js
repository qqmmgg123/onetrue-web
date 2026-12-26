"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { excerpt, displayTitle } from "../lib/format";
import {
  classicBody,
  classicTitle,
  hasClassicOriginal,
  isHant,
} from "../lib/han-script";
import { imageUrlsFromBody } from "../lib/quill-body";
import { bodyThumbUrl, coverListUrl, mediaDisplayUrl } from "../lib/media-url";
import { articleSharePath } from "../lib/site";
import { authorPath } from "../lib/shell-routes";
import UserAvatar from "./UserAvatar";

/** 搜索词在标题/摘要里加粗灰底标出（不区分大小写） */
function Highlight({ text, term }) {
  const s = String(text || "");
  const t = String(term || "").trim();
  if (!t) return s;
  const lower = s.toLowerCase();
  const key = t.toLowerCase();
  const out = [];
  let from = 0;
  let i = lower.indexOf(key);
  while (i >= 0) {
    if (i > from) out.push(s.slice(from, i));
    out.push(<mark key={i}>{s.slice(i, i + t.length)}</mark>);
    from = i + t.length;
    i = lower.indexOf(key, from);
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
}

/** 搜索命中在正文后段时，摘要从命中处附近截取 */
function excerptAround(body, term, max) {
  const plain = excerpt(body, 100000);
  const t = String(term || "").trim().toLowerCase();
  if (!t) return excerpt(body, max);
  const i = plain.toLowerCase().indexOf(t);
  if (i < 0 || i + t.length <= max) return excerpt(body, max);
  const start = Math.max(0, i - Math.floor(max / 3));
  const piece = plain.slice(start, start + max);
  return `…${piece}${start + max < plain.length ? "…" : ""}`;
}

/** 与 App 一致：按容器宽度决定列数，卡片按序轮流入列（瀑布流）。 */
function columnCountForWidth(w) {
  if (w >= 640) return 3;
  return 2;
}

function FeedCard({
  a,
  author,
  selectedId,
  onSelect,
  onRemove,
  removeTitle,
  highlight = "",
}) {
  const [hant, setHant] = useState(false);
  useEffect(() => {
    setHant(isHant());
  }, []);
  const original = hasClassicOriginal(a, hant);
  const shownBody = classicBody(a, hant);
  const title = displayTitle(classicTitle(a, hant), shownBody);
  const coverRaw = String(a.coverUrl || a.coverThumbUrl || "").trim();
  const coverSrc = coverRaw ? coverListUrl(coverRaw) : "";
  const hasCover = Boolean(coverSrc);
  const bodyImages = imageUrlsFromBody(a.body, a.format);
  const hasBodyImages = bodyImages.length > 0;
  const thumbs = bodyImages.slice(0, 3);
  const moreImages = bodyImages.length - thumbs.length;
  const chapters = Number(a.chapterCount) || 0;

  const href = articleSharePath(a.id);
  const authorHref = a.ownerId ? authorPath(a.ownerId) : "";

  function openArticle(e) {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    e.preventDefault();
    onSelect?.(a);
  }

  return (
    <article
      className={`feed-card${hasCover ? "" : " no-cover"}${
        hasBodyImages ? " has-body-images" : ""
      }${selectedId === a.id ? " active" : ""}`}
    >
      <a href={href} className="feed-card-main" onClick={openArticle}>
        {hasCover ? (
          <div className="cover has-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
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
                const card = e.currentTarget.closest(".feed-card");
                e.currentTarget.parentElement?.remove();
                card?.classList.add("no-cover");
              }}
            />
            {a.city ? <span className="cover-city">{a.city}</span> : null}
          </div>
        ) : null}
        <div className="body">
          <div
            key={original ? "orig-title" : "simp-title"}
            className="card-title"
            data-hans={original ? "" : undefined}
          >
            <Highlight text={title} term={highlight} />
          </div>
          {!hasCover && a.city ? <div className="card-city">{a.city}</div> : null}
          <div
            key={original ? "orig-excerpt" : "simp-excerpt"}
            className="card-excerpt"
            data-hans={original ? "" : undefined}
          >
            <Highlight
              text={excerptAround(shownBody, highlight, hasCover ? 100 : 180)}
              term={highlight}
            />
          </div>
          {hasBodyImages ? (
            <>
              <div className="card-thumbs">
                {thumbs.map((u) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={u}
                    className="card-thumb"
                    src={bodyThumbUrl(u)}
                    alt=""
                    loading="lazy"
                  />
                ))}
              </div>
              {moreImages > 0 ? (
                <div className="card-thumbs-more">还有{moreImages}张</div>
              ) : null}
            </>
          ) : null}
        </div>
      </a>
      {onRemove ? (
        <button
          type="button"
          className={`feed-remove${hasCover ? "" : " feed-remove-inline"}`}
          title={removeTitle}
          aria-label={removeTitle}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove(a);
          }}
        >
          ×
        </button>
      ) : null}
      <div className="card-foot">
        {authorHref ? (
          <a
            href={authorHref}
            className="card-foot-author"
            onClick={(e) => e.stopPropagation()}
          >
            <UserAvatar size="xs" profile={author} />
            <span className="card-foot-name">
              {author?.displayName || "作者"}
            </span>
          </a>
        ) : (
          <span className="card-foot-author">
            <UserAvatar size="xs" profile={author} />
            <span className="card-foot-name">
              {author?.displayName || "作者"}
            </span>
          </span>
        )}
        <span className="card-foot-meta">
          {chapters > 0 ? `${chapters}章 · ` : ""}♥ {a.recommendCount || 0}
        </span>
      </div>
    </article>
  );
}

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
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  highlight = "",
}) {
  const rootRef = useRef(null);
  const sentinelRef = useRef(null);
  const [cols, setCols] = useState(2);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const apply = () => {
      const w = el.clientWidth || window.innerWidth;
      setCols(columnCountForWidth(w));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!hasMore || !onLoadMore) return undefined;
    const el = sentinelRef.current;
    if (!el) return undefined;
    const root =
      el.closest(".main-body") ||
      el.closest(".shell-layer") ||
      null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root, rootMargin: "160px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, onLoadMore, articles?.length]);

  const columns = useMemo(() => {
    const buckets = Array.from({ length: cols }, () => []);
    (articles || []).forEach((a, i) => {
      buckets[i % cols].push(a);
    });
    return buckets;
  }, [articles, cols]);

  const empty = <div className="empty">{emptyText}</div>;
  if (!articles?.length && !loadingMore) {
    return wrapColumn ? (
      <div className="explore-column">{empty}</div>
    ) : (
      empty
    );
  }

  const loadMore = hasMore || loadingMore ? (
    <div className="feed-load-more" ref={sentinelRef}>
      {loadingMore ? "加载更多…" : "下滑加载更多"}
    </div>
  ) : null;

  const grid = (
    <>
      <div
        ref={rootRef}
        className="feed-masonry"
        style={{ "--feed-cols": cols }}
      >
        {columns.map((col, ci) => (
          <div key={ci} className="feed-masonry-col">
            {col.map((a) => (
              <FeedCard
                key={a.id}
                a={a}
                author={profiles?.[a.ownerId]}
                selectedId={selectedId}
                onSelect={onSelect}
                onRemove={onRemove}
                removeTitle={removeTitle}
                highlight={highlight}
              />
            ))}
          </div>
        ))}
      </div>
      {loadMore}
    </>
  );

  return wrapColumn ? (
    <div className="explore-column">{grid}</div>
  ) : (
    grid
  );
}
