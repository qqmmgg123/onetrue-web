"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  clearSearchHistory,
  fetchSearchSuggest,
  recordSearch,
} from "../lib/api";
import { IconClose, IconSearch } from "./icons";
import {
  ensureHanConverters,
  hansForSave,
  isHant,
} from "../lib/han-script";

const HISTORY_KEY = "tihu.explore.search.history";
const HISTORY_MAX = 10;
const SUGGEST_DEBOUNCE_MS = 200;

function readLocalHistory() {
  if (typeof window === "undefined") return [];
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(list) ? list.filter((s) => typeof s === "string") : [];
  } catch (_) {
    return [];
  }
}

function writeLocalHistory(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch (_) {}
}

function HighlightText({ text, keyword }) {
  const k = String(keyword || "").trim();
  const s = String(text || "");
  if (!k) return s;
  const i = s.toLowerCase().indexOf(k.toLowerCase());
  if (i < 0) return s;
  return (
    <>
      {s.slice(0, i)}
      <mark>{s.slice(i, i + k.length)}</mark>
      {s.slice(i + k.length)}
    </>
  );
}

/**
 * 觉照「推荐」顶部：版面（全部/感悟/经典）+ 该版面标签 + 搜索。
 * 搜索：空输入给最近搜索/热门搜索/热门标签；输入时下拉联想（版面、标签、文章标题、联想词），
 * 回车或选联想词才执行搜索并记录。
 */
export default function ExploreFilterBar({
  boards = [],
  board = "",
  onBoard,
  tags = [],
  tag = "",
  onTag,
  searchOpen = false,
  onCloseSearch,
  query = "",
  onQuery,
  hotTags = [],
  onOpenArticle,
  onPickBoard,
  onPickTag,
}) {
  const [input, setInput] = useState(query);
  const [history, setHistory] = useState([]);
  const [remoteHistory, setRemoteHistory] = useState(false);
  const [hot, setHot] = useState([]);
  const [suggest, setSuggest] = useState({ q: "", titles: [], terms: [] });
  const [dropOpen, setDropOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const timerRef = useRef(0);
  const suggestReqRef = useRef(0);

  useEffect(() => {
    if (!searchOpen) return;
    setInput(isHant() ? hansForSave(query) : query);
    setDropOpen(!query);
    queueMicrotask(() => inputRef.current?.focus());
    let alive = true;
    setHistory(readLocalHistory());
    if (isHant()) ensureHanConverters().catch(() => {});
    fetchSearchSuggest({})
      .catch(
        () =>
          new Promise((r) => setTimeout(r, 800)).then(() =>
            fetchSearchSuggest({}),
          ),
      )
      .then((data) => {
        if (!alive) return;
        setHot(Array.isArray(data?.hot) ? data.hot : []);
        if (Array.isArray(data?.history)) {
          setRemoteHistory(true);
          setHistory(data.history.slice(0, HISTORY_MAX));
        } else {
          setRemoteHistory(false);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const typed = (isHant() ? hansForSave(input) : input).trim();

  const boardHits = useMemo(() => {
    if (!typed) return [];
    const k = typed.toLowerCase();
    return boards.filter((b) => b.name.toLowerCase().includes(k));
  }, [boards, typed]);

  const tagHits = useMemo(() => {
    if (!typed) return [];
    const k = typed.toLowerCase();
    return hotTags.filter((t) => t.name.toLowerCase().includes(k)).slice(0, 4);
  }, [hotTags, typed]);

  const fresh = suggest.q === typed;
  const titleHits = fresh ? suggest.titles : [];
  const termHits = fresh
    ? suggest.terms.filter((t) => t.term !== typed).slice(0, 5)
    : [];

  const items = useMemo(() => {
    if (!typed) return [];
    return [
      { kind: "search", key: `q:${typed}`, term: typed },
      ...boardHits.map((b) => ({ kind: "board", key: `b:${b.id}`, board: b })),
      ...tagHits.map((t) => ({ kind: "tag", key: `t:${t.name}`, tag: t })),
      ...titleHits.map((a) => ({ kind: "article", key: `a:${a.id}`, article: a })),
      ...termHits.map((t) => ({ kind: "term", key: `s:${t.term}`, term: t.term })),
    ];
  }, [typed, boardHits, tagHits, titleHits, termHits]);

  function loadSuggest(v) {
    window.clearTimeout(timerRef.current);
    const q = v.trim();
    if (!q) return;
    timerRef.current = window.setTimeout(() => {
      const reqId = ++suggestReqRef.current;
      fetchSearchSuggest({ q, board })
        .then((data) => {
          if (reqId !== suggestReqRef.current) return;
          setSuggest({
            q,
            titles: Array.isArray(data?.titles) ? data.titles : [],
            terms: Array.isArray(data?.terms) ? data.terms : [],
          });
        })
        .catch(() => {});
    }, SUGGEST_DEBOUNCE_MS);
  }

  function changeInput(v) {
    const next = isHant() ? hansForSave(v) : v;
    setInput(next);
    setActive(-1);
    setDropOpen(true);
    loadSuggest(next);
    if (!next.trim() && query) onQuery?.("");
  }

  function remember(term) {
    const next = [term, ...history.filter((s) => s !== term)].slice(
      0,
      HISTORY_MAX,
    );
    setHistory(next);
    writeLocalHistory(
      [term, ...readLocalHistory().filter((s) => s !== term)].slice(
        0,
        HISTORY_MAX,
      ),
    );
  }

  function runSearch(term) {
    const raw = String(term || "").trim();
    const t = isHant() ? hansForSave(raw) : raw;
    window.clearTimeout(timerRef.current);
    setInput(t);
    setDropOpen(false);
    setActive(-1);
    onQuery?.(t);
    if (!t) return;
    remember(t);
    recordSearch(t).catch(() => {});
    inputRef.current?.blur();
  }

  function pick(item) {
    if (!item) return;
    if (item.kind === "search" || item.kind === "term") {
      runSearch(item.term);
    } else if (item.kind === "board") {
      setDropOpen(false);
      onPickBoard?.(item.board.id);
    } else if (item.kind === "tag") {
      setDropOpen(false);
      onPickTag?.(item.tag.name);
    } else if (item.kind === "article") {
      setDropOpen(false);
      recordSearch(typed).catch(() => {});
      onOpenArticle?.(item.article);
    }
  }

  function close() {
    window.clearTimeout(timerRef.current);
    setInput("");
    setDropOpen(false);
    onCloseSearch?.();
  }

  function clearHistory() {
    setHistory([]);
    writeLocalHistory([]);
    if (remoteHistory) clearSearchHistory().catch(() => {});
  }

  const boardName = boards.find((b) => b.id === board)?.name || "";
  const placeholder = boardName
    ? `在「${boardName}」中搜索标题、标签、正文`
    : "搜索标题、标签、正文";
  const showHome = searchOpen && !typed;
  const showDrop = searchOpen && dropOpen && Boolean(typed);

  function onKeyDown(e) {
    if (e.key === "ArrowDown" && showDrop && items.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp" && showDrop && items.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showDrop && active >= 0) pick(items[active]);
      else runSearch(input);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (showDrop) setDropOpen(false);
      else close();
    }
  }

  return (
    <div className="explore-filter">
      {searchOpen ? (
        <div className="explore-search-row">
          <div className="explore-search-wrap">
            <label className="explore-search-box">
              <IconSearch />
              <input
                ref={inputRef}
                type="search"
                value={input}
                placeholder={placeholder}
                enterKeyHint="search"
                maxLength={40}
                role="combobox"
                aria-expanded={showDrop}
                aria-controls="explore-search-drop"
                aria-activedescendant={
                  showDrop && active >= 0 ? `explore-opt-${active}` : undefined
                }
                onChange={(e) => changeInput(e.target.value)}
                onFocus={() => {
                  if (typed && typed !== query) setDropOpen(true);
                }}
                onKeyDown={onKeyDown}
              />
              {input ? (
                <button
                  type="button"
                  className="explore-search-clear"
                  aria-label="清空"
                  onClick={() => {
                    changeInput("");
                    inputRef.current?.focus();
                  }}
                >
                  <IconClose />
                </button>
              ) : null}
            </label>
            {showDrop ? (
              <ul
                id="explore-search-drop"
                className="explore-drop"
                role="listbox"
                onMouseDown={(e) => e.preventDefault()}
              >
                {items.map((it, i) => (
                  <li
                    key={it.key}
                    id={`explore-opt-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className={`explore-drop-item${i === active ? " active" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(it)}
                  >
                    {it.kind === "search" ? (
                      <>
                        <IconSearch />
                        <span className="explore-drop-text">
                          搜索「{it.term}」
                        </span>
                      </>
                    ) : it.kind === "board" ? (
                      <>
                        <span className="explore-drop-badge">版面</span>
                        <span className="explore-drop-text">
                          进入「{it.board.name}」
                        </span>
                      </>
                    ) : it.kind === "tag" ? (
                      <>
                        <span className="explore-drop-badge">标签</span>
                        <span className="explore-drop-text">
                          #<HighlightText text={it.tag.name} keyword={typed} />
                        </span>
                        <span className="explore-drop-meta">
                          {it.tag.count} 篇
                        </span>
                      </>
                    ) : it.kind === "article" ? (
                      <>
                        <span className="explore-drop-badge">文章</span>
                        <span className="explore-drop-text">
                          <HighlightText text={it.article.title} keyword={typed} />
                        </span>
                      </>
                    ) : (
                      <>
                        <IconSearch />
                        <span className="explore-drop-text">
                          <HighlightText text={it.term} keyword={typed} />
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <button type="button" className="explore-search-cancel" onClick={close}>
            取消
          </button>
        </div>
      ) : null}

      <div className="explore-boards" role="tablist" aria-label="版面">
        {[{ id: "", name: "全部" }, ...boards].map((b) => (
          <button
            key={b.id || "all"}
            type="button"
            role="tab"
            aria-selected={board === b.id}
            className={`explore-board${board === b.id ? " active" : ""}`}
            onClick={() => onBoard?.(b.id)}
          >
            {b.name}
          </button>
        ))}
      </div>

      {showHome ? (
        <div className="explore-suggest">
          {history.length ? (
            <div className="explore-suggest-group">
              <div className="explore-suggest-head">
                <span>最近搜索</span>
                <button type="button" onClick={clearHistory}>
                  清除
                </button>
              </div>
              <div className="explore-chips">
                {history.map((h) => (
                  <button
                    key={h}
                    type="button"
                    className="explore-chip"
                    onClick={() => runSearch(h)}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {hot.length ? (
            <div className="explore-suggest-group">
              <div className="explore-suggest-head">
                <span>热门搜索</span>
              </div>
              <ol className="explore-hot-list">
                {hot.map((h, i) => (
                  <li key={h.term}>
                    <button type="button" onClick={() => runSearch(h.term)}>
                      <span className={`explore-hot-rank${i < 3 ? " top" : ""}`}>
                        {i + 1}
                      </span>
                      <span className="explore-hot-term">{h.term}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {hotTags.length ? (
            <div className="explore-suggest-group">
              <div className="explore-suggest-head">
                <span>热门标签</span>
              </div>
              <div className="explore-chips">
                {hotTags.slice(0, 12).map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    className="explore-chip"
                    onClick={() => onPickTag?.(t.name)}
                  >
                    #{t.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {!history.length && !hot.length && !hotTags.length ? (
            <div className="explore-suggest-empty">
              输入标题、标签或正文里的词，按回车搜索
            </div>
          ) : null}
        </div>
      ) : null}

      {!searchOpen && tags.length ? (
        <div className="explore-tags" aria-label="标签">
          {tags.map((t) => (
            <button
              key={t.name}
              type="button"
              className={`explore-tag${tag === t.name ? " active" : ""}`}
              aria-pressed={tag === t.name}
              onClick={() => onTag?.(tag === t.name ? "" : t.name)}
            >
              {t.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
