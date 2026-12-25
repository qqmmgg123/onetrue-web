"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  IconBold,
  IconChapters,
  IconClearFormat,
  IconDivider,
  IconFormatAa,
  IconHeading,
  IconImage,
  IconListBullet,
  IconListOrdered,
  IconMic,
  IconQuote,
  IconSchedule,
  IconSend,
  IconUnderline,
} from "./icons";
import {
  createNote,
  fetchArticleTags,
  fetchChapters,
  updateNote,
} from "../lib/api";
import { apiUploadNoteImage } from "../lib/client-api";
import { COVER_PICK_MAX_BYTES, assertPickSize } from "../lib/image-prepare";
import { mediaDisplayUrl } from "../lib/media-url";
import { resolveNoteTitleForSave } from "../lib/format";
import {
  ARTICLE_BOARDS_FALLBACK,
  BOARD_TAG_MAX_COUNT,
  NOTE_TITLE_MAX_CHARS,
  TAG_MAX_CHARS,
  boardTagUsedCount,
  normalizeTagName,
  noteBodyMaxChars,
  parseNoteTags,
  tagNameError,
  validateBoardTags,
  validateBodyLength,
  validateTitleForSave,
} from "../lib/note-limits";
import {
  applySpanEdit,
  applySpanEditsSequential,
  coalesceEditSpanCalls,
  extractSpanEditIntents,
  missingSpanInsertTexts,
  normalizeNoteKind,
  pickDraftPlain,
  sanitizeAiPlainText,
} from "../lib/ai-plain";
import {
  bodyToStorage,
  isBodyEmpty,
  kStoredQuill,
  plainTextFromBody,
} from "../lib/quill-body";
import {
  ALL_DAY_REMIND_PRESETS,
  REMIND_OFFSET_PRESETS,
  allDayRemindAt,
  formatAllDayRemind,
  formatRemindOffset,
  fromDatetimeLocalValue,
  isRecurringFreq,
  kRecurByDayCodes,
  kRecurDaily,
  kRecurMonthly,
  kRecurOnce,
  kRecurWeekly,
  kRecurYearly,
  normalizeRecurFreq,
  offsetMinFromRemind,
  parseAllDayRemind,
  remindAtFromOffset,
  toDatetimeLocalValue,
  weekdayToByDay,
} from "../lib/note-recur";
import { AI_ASSISTANT_ENABLED } from "../lib/feature-flags";
import {
  PRACTICE_STYLE_SWATCHES,
  normalizePracticeStyleColor,
} from "../lib/practice-style-color";
import NoteAiPanel from "./NoteAiPanel";
import PracticeScopeDialog from "./PracticeScopeDialog";
import QuillBodyView from "./QuillBodyView";
import QuillEditorField from "./QuillEditorField";
import { openImageViewer } from "./ImageViewer";
import ScheduleWhenFields from "./ScheduleWhenFields";
import VoiceMicButton from "./VoiceMicButton";
import VoiceWave from "./VoiceWave";

const FALLBACK_RECOMMEND_TAGS = ["修行", "情感", "人生", "佛教"];
const RECOMMEND_TAG_MAX = 8;

function initialOffset(note, kind) {
  if (kind !== "practice") return 0;
  if (note?.remindOffsetMin != null) return Number(note.remindOffsetMin);
  if (note?.remindAt == null && note?.scheduleAt) return -1;
  return 0;
}

function initialAllDayRemind(note, kind) {
  if (kind !== "practice" || !note?.allDay) {
    return { daysBefore: -1, hour: 9, minute: 0 };
  }
  return parseAllDayRemind({
    scheduleAt: note.scheduleAt ? new Date(note.scheduleAt) : null,
    remindAt: note.remindAt ? new Date(note.remindAt) : null,
    remindOffsetMin: initialOffset(note, kind),
  });
}

function timeInputValue(hour, minute) {
  return `${String(hour ?? 9).padStart(2, "0")}:${String(minute ?? 0).padStart(2, "0")}`;
}

function parseTimeInput(raw) {
  const m = String(raw || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { hour: 9, minute: 0 };
  return {
    hour: Math.max(0, Math.min(23, Number(m[1]) || 0)),
    minute: Math.max(0, Math.min(59, Number(m[2]) || 0)),
  };
}

export function kindNoun(kind) {
  switch (kind) {
    case "practice":
      return "践行";
    case "insight":
      return "文章";
    default:
      return "念头";
  }
}

export function kindActionLabel(kind) {
  switch (kind) {
    case "practice":
      return "安排";
    case "insight":
      return "发布";
    default:
      return "保存";
  }
}

export function kindHint(kind) {
  switch (kind) {
    case "practice":
      return "具体事项…";
    case "insight":
      return "正文…";
    default:
      return "此刻的思绪和念头…";
  }
}

function titlePlaceholder() {
  return "标题";
}

function busyLabel(kind) {
  switch (kind) {
    case "practice":
      return "正在安排…";
    case "insight":
      return "正在发布…";
    default:
      return "正在保存…";
  }
}

const NoteEditor = forwardRef(function NoteEditor(
  {
    note = null,
    onCreated,
    onSaved,
    onAddChapter,
    onOpenChapter,
    onForkToKind,
    toast,
    initialScheduleAt = null,
    initialRemindAt = null,
    initialKind = null,
    initialParentUuid = null,
  },
  ref,
) {
  const editing = Boolean(note?.id);
  const defaultKind =
    normalizeNoteKind(note?.kind || initialKind, { fallbackThought: true }) ||
    (initialScheduleAt ? "practice" : "thought");
  const parentUuid =
    note?.parentUuid || initialParentUuid || null;
  const isChapter = Boolean(parentUuid);

  const [title, setTitle] = useState(note?.title || "");
  const [bodyOps, setBodyOps] = useState(null);
  // 可变 seed：AI 写入时同步，避免 imperative replace 失败或编辑器重挂载丢正文
  const [bodySeed, setBodySeed] = useState(note?.body || "");
  const [bodyFormat] = useState(note?.format || kStoredQuill);
  const [kind, setKind] = useState(defaultKind);
  const [city, setCity] = useState(note?.city || "");
  const [coverUrl, setCoverUrl] = useState(
    isChapter ? "" : note?.coverUrl || "",
  );
  /** 本地未上传封面 File；发布时直传原图 */
  const [coverLocalFile, setCoverLocalFile] = useState(
    isChapter ? null : note?.coverFile || null,
  );
  const [coverLocalPreviewUrl, setCoverLocalPreviewUrl] = useState("");
  const [boards, setBoards] = useState(ARTICLE_BOARDS_FALLBACK);
  const [board, setBoard] = useState(note?.board || "insight");
  const [tags, setTags] = useState(() => parseNoteTags(note?.tags));
  const [hotTagNames, setHotTagNames] = useState([]);
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [tagAskOpen, setTagAskOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState("");
  const [stashBusy, setStashBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPayload, setPreviewPayload] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [toolPanel, setToolPanel] = useState("");
  const [wideLayout, setWideLayout] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [scopeAsk, setScopeAsk] = useState(null); // { title, message, resolve }
  const quillRef = useRef(null);
  const editorLocked = busy || aiBusy;
  const micRef = useRef(null);
  const voiceInserting = useRef(false);
  const aiRefKey = note?.id || `draft:${defaultKind}`;

  async function reloadChapters() {
    if (!note?.id || kind !== "insight" || isChapter) {
      setChapters([]);
      return;
    }
    setChaptersLoading(true);
    try {
      const list = await fetchChapters(note.id);
      setChapters(list || []);
    } catch (_) {
      setChapters([]);
    } finally {
      setChaptersLoading(false);
    }
  }

  useEffect(() => {
    reloadChapters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id, kind, isChapter]);

  useEffect(() => {
    if (!coverLocalFile) {
      setCoverLocalPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(coverLocalFile);
    setCoverLocalPreviewUrl(url);
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    };
  }, [coverLocalFile]);

  function stopMicOnKeyboard() {
    if (voiceInserting.current) return;
    micRef.current?.stopIfActive?.();
    setVoiceOn(false);
    setToolPanel((cur) => (cur === "voice" ? "" : cur));
  }

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 861px)");
    const sync = () => setWideLayout(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const sync = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      setKeyboardOpen(covered > 120);
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, []);

  function openToolPanel(name) {
    if (editorLocked) return;
    if (name === "voice") {
      setToolPanel("voice");
      queueMicrotask(() => micRef.current?.start?.());
      return;
    }
    micRef.current?.stopIfActive?.();
    setVoiceOn(false);
    setToolPanel(name);
    if (name === "chapters") setTocOpen(true);
  }

  function closeToolPanel() {
    micRef.current?.stopIfActive?.();
    setVoiceOn(false);
    setToolPanel("");
  }

  function addTagName(raw) {
    const err = tagNameError(raw);
    if (err) {
      toast?.(err);
      return false;
    }
    const name = normalizeTagName(raw);
    if (tags.some((t) => t.toLowerCase() === name.toLowerCase())) {
      toast?.("这个标签已经加过了");
      return false;
    }
    if (boardTagUsedCount(board, [...tags, name]) > BOARD_TAG_MAX_COUNT) {
      toast?.(`版面和标签合计最多 ${BOARD_TAG_MAX_COUNT} 个`);
      return false;
    }
    setTags((prev) => [...prev, name]);
    return true;
  }

  // 践行一律排期；不再提供「不排期」开关。
  const [scheduleEnabled, setScheduleEnabled] = useState(() =>
    defaultKind === "practice" ||
      Boolean(note?.scheduleAt || initialScheduleAt),
  );
  const [allDay, setAllDay] = useState(() => Boolean(note?.allDay));
  const [scheduleLocal, setScheduleLocal] = useState(() =>
    toDatetimeLocalValue(
      note?.scheduleAt ||
        initialScheduleAt ||
        (defaultKind === "practice" || note?.kind === "practice"
          ? new Date(Date.now() + 5 * 60 * 1000)
          : null),
    ),
  );
  const [scheduleEndLocal, setScheduleEndLocal] = useState(() => {
    if (note?.scheduleEndAt) return toDatetimeLocalValue(note.scheduleEndAt);
    const start = note?.scheduleAt || initialScheduleAt;
    if (!start) return "";
    const s = new Date(start);
    if (Number.isNaN(s.getTime())) return "";
    return toDatetimeLocalValue(new Date(s.getTime() + 60 * 60 * 1000));
  });
  const [remindOffsetMin, setRemindOffsetMin] = useState(() =>
    initialOffset(note, defaultKind),
  );
  const [allDayRemind, setAllDayRemind] = useState(() =>
    initialAllDayRemind(note, defaultKind),
  );
  const [styleColor, setStyleColor] = useState(() =>
    normalizePracticeStyleColor(note?.styleColor),
  );
  const [recurFreq, setRecurFreq] = useState(() =>
    normalizeRecurFreq(note?.recurFreq),
  );
  const [recurByday, setRecurByday] = useState(
    () => note?.recurByday || weekdayToByDay(new Date()),
  );
  const [recurEndMode, setRecurEndMode] = useState(() => {
    if (note?.recurUntil) return "until";
    if (note?.recurCount) return "count";
    return "never";
  });
  const [recurUntilLocal, setRecurUntilLocal] = useState(() => {
    if (!note?.recurUntil) return "";
    const d = new Date(note.recurUntil);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [recurCount, setRecurCount] = useState(
    () => (note?.recurCount != null ? String(note.recurCount) : "10"),
  );

  const lockedFromCal = !editing && Boolean(initialScheduleAt);
  const baselineRef = useRef("");
  const baselineReady = useRef(false);

  function plainNow() {
    if (quillRef.current?.getPlain) {
      return quillRef.current.getPlain() || "";
    }
    if (bodyOps) {
      return bodyOps
        .map((o) => (typeof o.insert === "string" ? o.insert : ""))
        .join("")
        .replace(/\n+$/, "");
    }
    return plainTextFromBody(bodySeed, bodyFormat);
  }

  function snapshot(overrides = {}) {
    return JSON.stringify({
      title: String(overrides.title ?? title ?? "").trim(),
      plain: String(overrides.plain ?? plainNow() ?? "").trim(),
      kind: overrides.kind ?? kind,
      city: String(overrides.city ?? city ?? "").trim(),
      coverUrl: String(overrides.coverUrl ?? coverUrl ?? "").trim(),
      coverLocal: Boolean(overrides.coverLocal ?? coverLocalFile),
      board: overrides.board ?? board,
      tags: overrides.tags ?? tags,
      scheduleEnabled: overrides.scheduleEnabled ?? scheduleEnabled,
      scheduleLocal: overrides.scheduleLocal ?? scheduleLocal,
      scheduleEndLocal: overrides.scheduleEndLocal ?? scheduleEndLocal,
      allDay: overrides.allDay ?? allDay,
      remindOffsetMin: overrides.remindOffsetMin ?? remindOffsetMin,
      recurFreq: overrides.recurFreq ?? recurFreq,
      recurByday: overrides.recurByday ?? recurByday,
      recurEndMode: overrides.recurEndMode ?? recurEndMode,
      recurUntilLocal: overrides.recurUntilLocal ?? recurUntilLocal,
      recurCount: overrides.recurCount ?? recurCount,
    });
  }

  function clearLocalCoverPreview() {
    setCoverLocalFile(null);
    setCoverLocalPreviewUrl("");
  }

  async function pickCover() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        assertPickSize(file, {
          maxBytes: COVER_PICK_MAX_BYTES,
          label: "封面",
        });
        setCoverLocalFile(file);
        setCoverUrl("");
        toast?.("封面已添加，发布时再上传");
      } catch (e) {
        toast?.(e.message || "封面选择失败");
      }
    };
    input.click();
  }

  function markClean(overrides = {}) {
    baselineRef.current = snapshot(overrides);
    baselineReady.current = true;
  }

  function isDirty() {
    if (!baselineReady.current) return false;
    return snapshot() !== baselineRef.current;
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/article-boards")
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.boards) ? data.boards : [];
        if (list.length) setBoards(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (kind !== "insight") return undefined;
    let cancelled = false;
    fetchArticleTags({})
      .then((list) => {
        if (cancelled) return;
        setHotTagNames(
          (Array.isArray(list) ? list : []).map((t) => t?.name).filter(Boolean),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const recommendTags = useMemo(() => {
    const chosen = new Set(tags.map((t) => t.toLowerCase()));
    const seen = new Set();
    const out = [];
    for (const t of [...hotTagNames, ...FALLBACK_RECOMMEND_TAGS]) {
      const k = t.toLowerCase();
      if (chosen.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(t);
      if (out.length >= RECOMMEND_TAG_MAX) break;
    }
    return out;
  }, [hotTagNames, tags]);

  useEffect(() => {
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      const quillReady = Boolean(quillRef.current?.getPlain);
      if (quillReady || tries >= 50) {
        markClean();
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
    // 仅挂载时采基线（等 Quill 就绪，避免空正文基线导致误脏）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function optionsSnapshot() {
    return {
      kind,
      title,
      schedule_at:
        kind === "practice" && scheduleLocal
          ? fromDatetimeLocalValue(scheduleLocal)?.toISOString() || null
          : null,
      remind_at: (() => {
        if (kind !== "practice") return null;
        const sched = fromDatetimeLocalValue(scheduleLocal);
        const r = remindAtFromOffset(sched, remindOffsetMin);
        return r ? r.toISOString() : null;
      })(),
      recur_freq: recurFreq,
      recur_byday: recurByday,
      recur_until:
        recurEndMode === "until" && recurUntilLocal
          ? `${recurUntilLocal}T23:59:00`
          : null,
      recur_count:
        recurEndMode === "count" ? parseInt(recurCount, 10) || null : null,
      remind_offset_min: remindOffsetMin,
      listed: kind === "insight",
      city,
    };
  }

  function getDraft() {
    const plain =
      quillRef.current?.getPlain?.() ||
      (bodyOps
        ? bodyOps
            .map((o) => (typeof o.insert === "string" ? o.insert : ""))
            .join("")
            .replace(/\n+$/, "")
        : "");
    return {
      title,
      plain,
      options: optionsSnapshot(),
      optionsJson: JSON.stringify(optionsSnapshot()),
    };
  }

  function commitPlain(nextPlain) {
    const plain = String(nextPlain ?? "");
    const ops =
      quillRef.current?.replacePlain?.(plain) ||
      [
        {
          insert: plain.endsWith("\n") ? plain : `${plain}\n`,
        },
      ];
    setBodyOps(ops);
    setBodySeed(JSON.stringify(ops));
    return ops;
  }

  function applyTools(calls, { userText = "" } = {}) {
    const tips = [];
    // 同轮多次正文改动：先在本地 plain 上算完，最后只写回一次，避免中间态互相覆盖
    const plainBefore = plainNow() || "";
    let plainCursor = plainBefore;
    let bodyDirty = false;
    const queued = coalesceEditSpanCalls(calls || []);
    for (const call of queued) {
      const name = call.name;
      const args = call.args || {};
      switch (name) {
        case "set_title": {
          setTitle(String(args.title || "").trim());
          tips.push("已改标题");
          break;
        }
        case "append_draft": {
          const plain =
            pickDraftPlain(args) || sanitizeAiPlainText(args.plain || "");
          if (!plain) {
            tips.push("追加内容为空，未改动");
            break;
          }
          plainCursor = plainCursor.trim()
            ? `${plainCursor.trim()}\n${plain}`
            : plain;
          bodyDirty = true;
          tips.push("已追加正文");
          break;
        }
        case "edit_span": {
          const result = applySpanEdit(plainCursor, args);
          if (!result.ok) {
            tips.push(result.error || "局部编辑失败");
            break;
          }
          plainCursor = result.next;
          bodyDirty = true;
          tips.push(result.tip || "已局部编辑");
          break;
        }
        case "replace_draft": {
          const plain = pickDraftPlain(args) || sanitizeAiPlainText(args.plain || "");
          if (!plain) {
            tips.push("正文为空，未改动");
            break;
          }
          plainCursor = plain;
          bodyDirty = true;
          tips.push("已写入正文");
          break;
        }
        case "replace_delta": {
          if (Array.isArray(args.delta)) {
            if (bodyDirty) commitPlain(plainCursor);
            bodyDirty = false;
            const ops =
              quillRef.current?.replaceDelta?.(args.delta) || args.delta;
            setBodyOps(ops);
            setBodySeed(JSON.stringify(ops));
            plainCursor = plainNow() || plainCursor;
            tips.push("已按富文本写入正文");
          } else {
            tips.push("replace_delta 无效");
          }
          break;
        }
        case "apply_format": {
          quillRef.current?.applyFormat?.(args);
          tips.push("已套用格式");
          break;
        }
        case "set_note_options": {
          if (args.kind != null && String(args.kind).trim()) {
            const raw = String(args.kind).trim();
            const k = normalizeNoteKind(raw);
            if (k) {
              setKind(k);
              if (k === "practice") {
                setScheduleEnabled(true);
                if (!scheduleLocal) {
                  setScheduleLocal(
                    toDatetimeLocalValue(
                      initialScheduleAt || new Date(Date.now() + 5 * 60 * 1000),
                    ),
                  );
                }
              } else {
                setScheduleEnabled(false);
              }
            } else {
              tips.push(`未识别的类型「${raw}」`);
            }
          }
          if (args.title != null) setTitle(String(args.title).trim());
          if (args.city != null) setCity(String(args.city).trim());
          if (args.schedule_at != null) {
            const raw = String(args.schedule_at || "").trim();
            const asPractice =
              normalizeNoteKind(args.kind || kind) === "practice";
            if (!raw) {
              if (asPractice) {
                setScheduleLocal(
                  toDatetimeLocalValue(new Date(Date.now() + 5 * 60 * 1000)),
                );
              } else setScheduleLocal("");
            } else setScheduleLocal(toDatetimeLocalValue(args.schedule_at));
          }
          if (args.remind_at != null) {
            const raw = String(args.remind_at || "").trim();
            const asPractice =
              normalizeNoteKind(args.kind || kind) === "practice";
            if (asPractice) {
              if (!raw) {
                setRemindOffsetMin(-1);
              } else {
                const remind = new Date(raw);
                const sched =
                  fromDatetimeLocalValue(
                    args.schedule_at
                      ? toDatetimeLocalValue(args.schedule_at)
                      : scheduleLocal,
                  ) || null;
                if (!Number.isNaN(remind.getTime()) && sched) {
                  const mins = Math.round(
                    (sched.getTime() - remind.getTime()) / 60000,
                  );
                  setRemindOffsetMin(mins < 0 ? 0 : mins);
                }
              }
            }
          }
          if (args.recur_freq != null) {
            setRecurFreq(normalizeRecurFreq(args.recur_freq));
          }
          if (args.recur_byday != null) {
            setRecurByday(String(args.recur_byday).toUpperCase());
          }
          if (args.recur_until != null && String(args.recur_until).trim()) {
            setRecurEndMode("until");
            const d = new Date(args.recur_until);
            if (!Number.isNaN(d.getTime())) {
              const pad = (n) => String(n).padStart(2, "0");
              setRecurUntilLocal(
                `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
              );
            }
          } else if (args.recur_count != null) {
            setRecurEndMode("count");
            setRecurCount(String(args.recur_count));
          }
          if (args.remind_offset_min != null) {
            const m = Number(args.remind_offset_min);
            setRemindOffsetMin(Number.isFinite(m) && m < 0 ? -1 : m || 0);
          }
          if (args.listed != null) {
            const on =
              args.listed === true ||
              args.listed === 1 ||
              String(args.listed) === "true";
            if (on && kind !== "insight") {
              setKind("insight");
            }
          }
          tips.push("已更新笔记选项");
          break;
        }
        default:
          tips.push(`未知工具：${name}`);
      }
    }

    // 模型常漏掉「后面写」或误用 insert_before：按用户话术从改前正文确定性重放
    const intents = extractSpanEditIntents(userText);
    if (intents.length) {
      const missing = missingSpanInsertTexts(plainCursor, intents);
      if (missing.length) {
        const repaired = applySpanEditsSequential(plainBefore, intents);
        if (repaired.tips.length) {
          plainCursor = repaired.plain;
          bodyDirty = true;
          for (let i = tips.length - 1; i >= 0; i -= 1) {
            if (tipIsSpanEditSafe(tips[i])) tips.splice(i, 1);
          }
          tips.push(...repaired.tips);
        }
      }
    }

    if (bodyDirty) commitPlain(plainCursor);
    return tips;
  }

  function tipIsSpanEditSafe(tip) {
    return /已删除指定片段|已改写指定片段|已在指定句/.test(String(tip || ""));
  }

  function askPracticeScope(titleText, message) {
    return new Promise((resolve) => {
      setScopeAsk({ title: titleText, message, resolve });
    });
  }

  async function handleSave({
    silentEmpty = false,
    skipNavigate = false,
    stash = false,
  } = {}) {
    const ops = bodyOps ?? quillRef.current?.getOps?.() ?? null;
    const storedBody =
      ops != null
        ? bodyToStorage(ops)
        : bodySeed
          ? bodySeed.trim().startsWith("[")
            ? bodySeed
            : bodyToStorage([
                {
                  insert: bodySeed.endsWith("\n") ? bodySeed : `${bodySeed}\n`,
                },
              ])
          : bodyToStorage([{ insert: "\n" }]);
    if (!String(title).trim() && isBodyEmpty(ops ?? storedBody, kStoredQuill)) {
      if (silentEmpty) return null;
      toast?.(`请填写标题或正文`);
      throw new Error("请填写标题或正文");
    }
    const titleErr = validateTitleForSave({
      kind,
      title,
      publishing: kind === "insight" && !stash,
    });
    if (titleErr) {
      toast?.(titleErr);
      throw new Error(titleErr);
    }
    const bodyErr = validateBodyLength({
      kind,
      body: storedBody,
      format: kStoredQuill,
    });
    if (bodyErr) {
      toast?.(bodyErr);
      throw new Error(bodyErr);
    }
    if (kind === "insight" && !isChapter) {
      const taxErr = validateBoardTags({
        board,
        tags,
        publishing: !stash,
      });
      if (taxErr) {
        toast?.(taxErr);
        throw new Error(taxErr);
      }
    }

    // 重复系列先问作用域，再进 busy，避免弹层被锁死
    let editScope = null;
    if (
      editing &&
      kind === "practice" &&
      isRecurringFreq(note?.recurFreq) &&
      (scheduleLocal || note?.scheduleAt)
    ) {
      const scopeName = (title || "").trim() || kindNoun(kind);
      editScope = await askPracticeScope(
        "保存周期践行",
        `「${scopeName}」是周期系列，要保存到哪一种？`,
      );
      if (!editScope) return note;
    }

    const canHaveCover =
      (kind === "insight" || kind === "practice") && !isChapter;
    const uploadingCover = canHaveCover && Boolean(coverLocalFile);
    setBusyMessage(
      stash
        ? uploadingCover
          ? "正在上传封面、保存…"
          : "正在保存…"
        : uploadingCover
          ? "正在上传封面、发布…"
          : busyLabel(kind),
    );
    setStashBusy(Boolean(stash));
    setBusy(true);
    try {
      // 与 App 一致：笔记/备忘无标题时用正文首行截取落库
      const resolvedTitle = resolveNoteTitleForSave({
        kind,
        title,
        body: storedBody,
        format: kStoredQuill,
      });
      let nextCoverUrl = canHaveCover ? String(coverUrl || "").trim() : "";
      if (uploadingCover) {
        const uploaded = await apiUploadNoteImage(coverLocalFile, {
          kind: "covers",
        });
        nextCoverUrl = uploaded.url;
        setCoverUrl(nextCoverUrl);
        clearLocalCoverPreview();
      }
      const payload = {
        title: resolvedTitle,
        body: storedBody,
        format: kStoredQuill,
        kind,
        city: isChapter ? "" : city,
        coverUrl: nextCoverUrl,
        coverThumbUrl: "",
        listingStatus: kind === "insight" && !stash ? "listed" : "draft",
        board: kind === "insight" && !isChapter ? board : "",
        tags: kind === "insight" && !isChapter ? tags : [],
        inPool: Boolean(stash),
      };
      if (isChapter) {
        payload.parentUuid = parentUuid;
      }
      if (kind === "practice") {
        const scheduleAt =
          fromDatetimeLocalValue(scheduleLocal) ||
          (initialScheduleAt ? new Date(initialScheduleAt) : null) ||
          new Date(Date.now() + 5 * 60 * 1000);
        if (!scheduleAt) {
          toast?.("践行必须排期，请设置日程时间");
          throw new Error("践行必须排期");
        }
        payload.allDay = Boolean(allDay);
        let endAt = fromDatetimeLocalValue(scheduleEndLocal);
        if (allDay) {
          const day = new Date(
            scheduleAt.getFullYear(),
            scheduleAt.getMonth(),
            scheduleAt.getDate(),
          );
          payload.scheduleAt = day.toISOString();
          let endDay = endAt
            ? new Date(
                endAt.getFullYear(),
                endAt.getMonth(),
                endAt.getDate(),
              )
            : day;
          // exclusive 次日 0 点：展示日 = endAt - 1ms
          if (
            endAt &&
            endAt.getHours() === 0 &&
            endAt.getMinutes() === 0 &&
            endAt > day
          ) {
            const last = new Date(endAt.getTime() - 1);
            endDay = new Date(
              last.getFullYear(),
              last.getMonth(),
              last.getDate(),
            );
          }
          if (endDay < day) endDay = day;
          endAt = new Date(endDay.getTime() + 24 * 3600 * 1000);
        } else {
          // 非全天：强制同一天的时间段
          if (!endAt) endAt = new Date(scheduleAt.getTime() + 60 * 60 * 1000);
          endAt = new Date(
            scheduleAt.getFullYear(),
            scheduleAt.getMonth(),
            scheduleAt.getDate(),
            endAt.getHours(),
            endAt.getMinutes(),
          );
          if (endAt <= scheduleAt) {
            endAt = new Date(scheduleAt.getTime() + 60 * 60 * 1000);
          }
          payload.scheduleAt = scheduleAt.toISOString();
        }
        payload.scheduleEndAt = endAt.toISOString();
        const freq = normalizeRecurFreq(recurFreq);
        payload.recurFreq = freq === kRecurOnce ? "" : freq;
        payload.recurByday =
          freq === kRecurWeekly
            ? recurByday || weekdayToByDay(scheduleAt)
            : null;
        if (freq !== kRecurOnce && recurEndMode === "until" && recurUntilLocal) {
          payload.recurUntil = new Date(
            `${recurUntilLocal}T23:59:00`,
          ).toISOString();
          payload.recurCount = null;
        } else if (freq !== kRecurOnce && recurEndMode === "count") {
          const c = parseInt(recurCount, 10);
          payload.recurCount = Number.isFinite(c) && c > 0 ? c : 10;
          payload.recurUntil = null;
        } else {
          payload.recurUntil = null;
          payload.recurCount = null;
        }
        if (allDay) {
          const startDay = new Date(
            scheduleAt.getFullYear(),
            scheduleAt.getMonth(),
            scheduleAt.getDate(),
          );
          if (Number(allDayRemind?.daysBefore) < 0) {
            payload.remindOffsetMin = -1;
            payload.remindAt = null;
          } else {
            const rem = allDayRemindAt(startDay, allDayRemind);
            payload.remindAt = rem ? rem.toISOString() : null;
            const schedForOffset = new Date(payload.scheduleAt);
            payload.remindOffsetMin = rem
              ? offsetMinFromRemind(schedForOffset, rem)
              : -1;
          }
        } else {
          payload.remindOffsetMin = remindOffsetMin;
          const remind = remindAtFromOffset(scheduleAt, remindOffsetMin);
          payload.remindAt = remind ? remind.toISOString() : null;
        }
        payload.styleColor = normalizePracticeStyleColor(styleColor);
      } else {
        payload.scheduleAt = null;
        payload.scheduleEndAt = null;
        payload.allDay = false;
        payload.remindAt = null;
        payload.recurFreq = "";
        payload.remindOffsetMin = 0;
      }

      let saved;
      if (editScope) {
        const scope = editScope;
        const { withOverride, truncatedBefore } = await import(
          "../lib/recur-exceptions"
        );
        const seriesAt = new Date(
          note.scheduleAt || payload.scheduleAt,
        );
        if (scope === "thisOnly") {
          // 风格色属于整条系列，不进 occurrence override
          saved = await updateNote(note.id, {
            styleColor: payload.styleColor,
            recurExceptions: withOverride(note.recurExceptions, {
              occurrenceAt: seriesAt.toISOString(),
              scheduleAt: payload.scheduleAt,
              scheduleEndAt: payload.scheduleEndAt,
              allDay: payload.allDay,
              title: payload.title,
              body: payload.body,
            }),
          });
        } else if (scope === "thisAndFollowing") {
          const untilDay = new Date(
            seriesAt.getFullYear(),
            seriesAt.getMonth(),
            seriesAt.getDate() - 1,
            23,
            59,
            59,
            999,
          );
          const start = note.scheduleAt ? new Date(note.scheduleAt) : null;
          if (start && start.getTime() >= seriesAt.getTime()) {
            saved = await updateNote(note.id, payload);
          } else {
            await updateNote(note.id, {
              recurUntil: untilDay.toISOString(),
              recurCount: null,
              recurExceptions: truncatedBefore(note.recurExceptions, seriesAt),
            });
            saved = await createNote(payload);
          }
        } else {
          saved = await updateNote(note.id, payload);
        }
      } else {
        saved = editing
          ? await updateNote(note.id, payload)
          : await createNote(payload);
      }
      if (stash && !saved?.inPool) {
        throw new Error("未能放入念池");
      }
      const titleForBaseline =
        resolvedTitle || String(title || "").trim();
      if (resolvedTitle && resolvedTitle !== String(title || "").trim()) {
        setTitle(resolvedTitle);
      }
      toast?.(
        stash
          ? note?.id && !note?.inPool
            ? "已放入念池"
            : "已暂存到念池"
          : editing
            ? `已${kindActionLabel(kind)}`
            : kind === "thought"
              ? "已保存"
              : `已${kindActionLabel(kind)}`,
      );
      // 用落库标题 + 当前正文采基线，避免 setTitle 异步导致「已保存仍脏」
      markClean({
        title: titleForBaseline,
        plain: String(plainNow() || "").trim(),
      });
      if (!skipNavigate) {
        if (editing) await onSaved?.(saved);
        else await onCreated?.(saved);
      }
      return saved;
    } catch (e) {
      toast?.(e.message || (stash ? "保存失败" : `${kindActionLabel(kind)}失败`));
      throw e;
    } finally {
      setBusy(false);
      setStashBusy(false);
      setBusyMessage("");
    }
  }

  useImperativeHandle(ref, () => ({
    isDirty,
    getKind: () => kind,
    /** 离开页面前保存：不触发 onCreated/onSaved 导航，由外壳接手 */
    async save() {
      return handleSave({ skipNavigate: true });
    },
    async stash() {
      return handleSave({ skipNavigate: true, stash: true });
    },
    leaveKind() {
      if (kind !== "insight" && kind !== "practice") return "stash";
      if (isChapter) return "update";
      if (!note?.id || note?.inPool) return "stash";
      return "update";
    },
  }));

  const action = kindActionLabel(kind);
  const canEditCover =
    (kind === "insight" || kind === "practice") && !isChapter;
  const hasCover = Boolean(coverLocalPreviewUrl || coverUrl);
  const [headSlot, setHeadSlot] = useState(null);

  useLayoutEffect(() => {
    setHeadSlot(document.getElementById("compose-head-actions"));
  }, []);

  const coverActions = canEditCover ? (
    <>
      <button
        type="button"
        className="compose-mini-btn"
        disabled={editorLocked}
        onClick={pickCover}
      >
        + 封面
      </button>
    </>
  ) : null;

  return (
    <div
      className={`note-editor-split compose-editor${AI_ASSISTANT_ENABLED ? "" : " solo"}`}
    >
      <div className="note-editor-col">
      {headSlot && coverActions ? createPortal(coverActions, headSlot) : null}
      <div className="compose-stage">
        {canEditCover && hasCover ? (
          <div className="compose-cover-thumb">
            <button
              type="button"
              className="compose-cover-thumb-btn"
              onClick={() =>
                openImageViewer(coverLocalPreviewUrl || coverUrl, {
                  download: false,
                })
              }
              aria-label="查看封面"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverLocalPreviewUrl || mediaDisplayUrl(coverUrl)}
                alt="封面"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </button>
            <button
              type="button"
              className="compose-cover-clear"
              disabled={editorLocked}
              aria-label="清除封面"
              onClick={() => {
                clearLocalCoverPreview();
                setCoverUrl("");
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        <div className="compose-title-field">
          <input
            value={title}
            disabled={editorLocked}
            onChange={(e) => {
              setTitle(e.target.value);
              stopMicOnKeyboard();
            }}
            placeholder={titlePlaceholder()}
            maxLength={NOTE_TITLE_MAX_CHARS}
            aria-label="标题"
          />
        </div>
        <div className="compose-rule" aria-hidden />

        <div className="compose-body">
          <div className="quill-with-mic">
            <QuillEditorField
              ref={quillRef}
              body={bodySeed}
              format={bodyFormat}
              placeholder={
                isChapter
                  ? "写这一章的内容…"
                  : kindHint(kind)
              }
              readOnly={editorLocked}
              onChange={(ops) => {
                setBodyOps(ops);
                stopMicOnKeyboard();
              }}
            />
          </div>
        </div>

        {toolPanel === "chapters" && kind === "insight" && !isChapter ? (
          <div className={`compose-tool-panel insight-chapters-field${(tocOpen || wideLayout) && chapters.length > 0 ? " toc-open" : ""}`}>
            <div className="insight-chapters-bar">
              <button
                type="button"
                className="compose-mini-btn"
                disabled={editorLocked}
                onClick={() => {
                  if (!note?.id) {
                    toast?.("请先保存文章，再添加章节");
                    return;
                  }
                  onAddChapter?.(note);
                }}
              >
                添加章节
              </button>
              {chapters.length > 0 && !wideLayout ? (
                <button
                  type="button"
                  className="compose-mini-btn"
                  disabled={editorLocked || chaptersLoading}
                  onClick={() => setTocOpen((v) => !v)}
                >
                  {tocOpen ? "收起目录" : "目录"}
                </button>
              ) : null}
            </div>
            {(tocOpen || wideLayout) && chapters.length > 0 ? (
              <ol className="insight-chapter-toc">
                {chapters.map((c, i) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="insight-chapter-toc-item"
                      disabled={editorLocked}
                      onClick={() => onOpenChapter?.(c, note)}
                    >
                      <span className="idx">{i + 1}</span>
                      <span className="ttl">{c.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
            <div className="compose-panel-cancel">
              <button type="button" className="btn ghost" onClick={closeToolPanel}>
                关闭
              </button>
            </div>
          </div>
        ) : null}

        {toolPanel === "schedule" && kind === "practice" ? (
          <div className="compose-tool-panel schedule-opts">
            <div
              style={
                editorLocked
                  ? { opacity: 0.55, pointerEvents: "none" }
                  : undefined
              }
            >
            <p className="hint" style={{ margin: "0 0 8px" }}>
              践行须排期到日历
            </p>
            <label className="schedule-all-day">
              <input
                type="checkbox"
                checked={allDay}
                disabled={editorLocked}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAllDay(next);
                  const s =
                    fromDatetimeLocalValue(scheduleLocal) ||
                    new Date(Date.now() + 5 * 60000);
                  if (next) {
                    const day = new Date(
                      s.getFullYear(),
                      s.getMonth(),
                      s.getDate(),
                    );
                    setScheduleLocal(toDatetimeLocalValue(day));
                    // 结束日默认可与开始同一天（排他次日 0 点）
                    setScheduleEndLocal(
                      toDatetimeLocalValue(
                        new Date(day.getTime() + 24 * 3600 * 1000),
                      ),
                    );
                    setAllDayRemind(
                      Number(remindOffsetMin) < 0
                        ? { daysBefore: -1, hour: 9, minute: 0 }
                        : { daysBefore: 1, hour: 9, minute: 0 },
                    );
                  } else {
                    const start = new Date(
                      s.getFullYear(),
                      s.getMonth(),
                      s.getDate(),
                      9,
                      0,
                    );
                    setScheduleLocal(toDatetimeLocalValue(start));
                    setScheduleEndLocal(
                      toDatetimeLocalValue(
                        new Date(start.getTime() + 60 * 60000),
                      ),
                    );
                    if (Number(allDayRemind?.daysBefore) >= 0) {
                      const rem = allDayRemindAt(start, allDayRemind);
                      setRemindOffsetMin(
                        rem ? offsetMinFromRemind(start, rem) : -1,
                      );
                    }
                  }
                }}
              />
              <span>跨天</span>
            </label>
            <div className="field">
              <label>{allDay ? "起止日期" : "日期与时间"}</label>
              <ScheduleWhenFields
                allDay={allDay}
                disabled={editorLocked}
                start={fromDatetimeLocalValue(scheduleLocal)}
                end={fromDatetimeLocalValue(scheduleEndLocal)}
                onChange={({ start, end, allDay: ad }) => {
                  setAllDay(Boolean(ad));
                  setScheduleLocal(toDatetimeLocalValue(start));
                  setScheduleEndLocal(toDatetimeLocalValue(end));
                }}
              />
            </div>

            <div className="field">
              <label>周期</label>
              <div className="chip-row">
                {[
                  [kRecurOnce, "一次性"],
                  [kRecurDaily, "每天"],
                  [kRecurWeekly, "每周"],
                  [kRecurMonthly, "每月"],
                  [kRecurYearly, "每年"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip ${recurFreq === id ? "on" : ""}`}
                    onClick={() => {
                      setRecurFreq(id);
                      if (id === kRecurOnce) setRecurEndMode("never");
                      if (id === kRecurWeekly && scheduleLocal) {
                        const d = fromDatetimeLocalValue(scheduleLocal);
                        if (d) setRecurByday(weekdayToByDay(d));
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {recurFreq === kRecurWeekly ? (
              <div className="field">
                <label>每周几</label>
                <div className="chip-row">
                  {kRecurByDayCodes.map((code, i) => {
                    const labels = ["一", "二", "三", "四", "五", "六", "日"];
                    return (
                      <button
                        key={code}
                        type="button"
                        className={`chip ${recurByday === code ? "on" : ""}`}
                        onClick={() => setRecurByday(code)}
                      >
                        周{labels[i]}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {isRecurringFreq(recurFreq) ? (
              <div className="field">
                <label>结束</label>
                <div className="chip-row" style={{ marginBottom: 8 }}>
                  {[
                    ["never", "永不"],
                    ["until", "结束日期"],
                    ["count", "周期次数"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`chip ${recurEndMode === id ? "on" : ""}`}
                      onClick={() => setRecurEndMode(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {recurEndMode === "until" ? (
                  <input
                    type="date"
                    value={recurUntilLocal}
                    onChange={(e) => setRecurUntilLocal(e.target.value)}
                  />
                ) : null}
                {recurEndMode === "count" ? (
                  <input
                    type="number"
                    min={1}
                    value={recurCount}
                    onChange={(e) => setRecurCount(e.target.value)}
                    placeholder="次数"
                    style={{ maxWidth: 120 }}
                  />
                ) : null}
              </div>
            ) : null}

            <div className="field">
              <label>
                风格色 ·{" "}
                {PRACTICE_STYLE_SWATCHES.find(
                  (s) =>
                    normalizePracticeStyleColor(s.hex) ===
                    normalizePracticeStyleColor(styleColor),
                )?.name || "默认"}
              </label>
              <div className="practice-style-swatches" role="listbox" aria-label="风格色">
                {PRACTICE_STYLE_SWATCHES.map((s) => {
                  const hex = normalizePracticeStyleColor(s.hex);
                  const on = hex === normalizePracticeStyleColor(styleColor);
                  return (
                    <button
                      key={s.name}
                      type="button"
                      role="option"
                      aria-selected={on}
                      title={s.name}
                      className={`practice-style-dot${on ? " on" : ""}${
                        !hex ? " is-default" : ""
                      }`}
                      style={hex ? { background: hex } : undefined}
                      onClick={() => setStyleColor(hex)}
                    />
                  );
                })}
              </div>
            </div>

            <div className="field">
              <label>
                提醒 ·{" "}
                {allDay
                  ? formatAllDayRemind(allDayRemind)
                  : formatRemindOffset(remindOffsetMin)}
              </label>
              {allDay ? (
                <>
                  <div className="chip-row">
                    {ALL_DAY_REMIND_PRESETS.map((p) => {
                      const on =
                        Number(allDayRemind?.daysBefore) === p.daysBefore &&
                        (p.daysBefore < 0 ||
                          (Number(allDayRemind?.hour) === p.hour &&
                            Number(allDayRemind?.minute) === p.minute));
                      return (
                        <button
                          key={`${p.daysBefore}-${p.hour}-${p.minute}`}
                          type="button"
                          className={`chip ${on ? "on" : ""}`}
                          onClick={() =>
                            setAllDayRemind({
                              daysBefore: p.daysBefore,
                              hour: p.hour,
                              minute: p.minute,
                            })
                          }
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  {Number(allDayRemind?.daysBefore) >= 0 ? (
                    <div
                      className="chip-row"
                      style={{ marginTop: 8, alignItems: "center", gap: 8 }}
                    >
                      <label style={{ margin: 0, fontSize: 13 }}>
                        提前
                        <input
                          type="number"
                          min={0}
                          value={Math.max(0, Number(allDayRemind.daysBefore) || 0)}
                          onChange={(e) => {
                            const n = parseInt(e.target.value, 10);
                            setAllDayRemind((prev) => ({
                              ...prev,
                              daysBefore: Number.isFinite(n) && n >= 0 ? n : 0,
                            }));
                          }}
                          style={{ width: 64, margin: "0 6px" }}
                        />
                        天，在
                      </label>
                      <input
                        type="time"
                        value={timeInputValue(
                          allDayRemind.hour,
                          allDayRemind.minute,
                        )}
                        onChange={(e) => {
                          const t = parseTimeInput(e.target.value);
                          setAllDayRemind((prev) => ({
                            ...prev,
                            hour: t.hour,
                            minute: t.minute,
                          }));
                        }}
                      />
                      <span style={{ fontSize: 13 }}>提醒</span>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="chip-row">
                  {REMIND_OFFSET_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      className={`chip ${remindOffsetMin === p.value ? "on" : ""}`}
                      onClick={() => setRemindOffsetMin(p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            </div>
            <div className="compose-panel-cancel">
              <button type="button" className="btn ghost" onClick={closeToolPanel}>
                关闭
              </button>
            </div>
          </div>
        ) : null}

        {toolPanel === "format" ? (
          <div className="compose-tool-panel compose-format-panel">
            <div className="compose-format-grid">
            {[
              ["header", "标题", IconHeading],
              ["bold", "粗体", IconBold],
              ["ordered", "有序列表", IconListOrdered],
              ["bullet", "无序列表", IconListBullet],
              ["underline", "下划线", IconUnderline],
              ["blockquote", "引用", IconQuote],
            ].map(([id, label, Icon]) => {
              const fmt = quillRef.current?.getFormat?.() || {};
              const on =
                id === "header"
                  ? fmt.header === 1
                  : id === "ordered"
                    ? fmt.list === "ordered"
                    : id === "bullet"
                      ? fmt.list === "bullet"
                      : Boolean(fmt[id]);
              return (
                <button
                  key={id}
                  type="button"
                  className={`compose-format-row${on ? " on" : ""}`}
                  onClick={() => {
                    quillRef.current?.toggleFormat?.(id);
                    setBodyOps(quillRef.current?.getOps?.() || bodyOps);
                  }}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="compose-format-row"
              onClick={() => quillRef.current?.insertDivider?.()}
            >
              <IconDivider />
              <span>分割线</span>
            </button>
            <button
              type="button"
              className="compose-format-row"
              onClick={() => quillRef.current?.clearFormat?.()}
            >
              <IconClearFormat />
              <span>清除格式</span>
            </button>
            </div>
            <div className="compose-panel-cancel">
              <button type="button" className="btn ghost" onClick={closeToolPanel}>
                关闭
              </button>
            </div>
          </div>
        ) : null}

        {toolPanel === "voice" ? (
          <div className="compose-tool-panel compose-voice-panel">
            <VoiceWave active={voiceOn} />
            <p className="compose-voice-hint">{voiceOn ? "正在听…" : "准备听写"}</p>
            <div className="compose-voice-engine" hidden>
              <VoiceMicButton
                ref={micRef}
                toast={toast}
                onActiveChange={(on) => {
                  setVoiceOn(on);
                  if (!on && voiceOn) {
                    setToolPanel((cur) => (cur === "voice" ? "" : cur));
                  }
                }}
                onText={(t) => {
                  voiceInserting.current = true;
                  try {
                    quillRef.current?.insertText?.(t);
                  } finally {
                    queueMicrotask(() => {
                      voiceInserting.current = false;
                    });
                  }
                }}
              />
            </div>
            <div className="compose-panel-cancel">
              <button type="button" className="btn ghost" onClick={closeToolPanel}>
                关闭
              </button>
            </div>
          </div>
        ) : null}

        {toolPanel === "board" && kind === "insight" && !isChapter ? (
          <div className={`compose-tool-panel compose-tax-bar${boardMenuOpen ? " menu-open" : ""}`}>
            <div className="compose-tax-row">
              <span className="compose-tax-label">发布到</span>
              <div className="compose-board-pick">
                <button
                  type="button"
                  className="compose-chip on"
                  disabled={editorLocked}
                  onClick={() => setBoardMenuOpen((v) => !v)}
                >
                  {(boards.find((b) => b.id === board) || {}).name || "选择版面"} ▾
                </button>
                {boardMenuOpen ? (
                  <div className="compose-board-menu" role="listbox">
                    {boards.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={b.id === board ? "on" : ""}
                        onClick={() => {
                          setBoard(b.id);
                          setBoardMenuOpen(false);
                        }}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              {tags.map((t) => (
                <span key={t} className="compose-chip">
                  <span>{t}</span>
                  <button
                    type="button"
                    className="compose-chip-x"
                    disabled={editorLocked}
                    aria-label={`移除标签 ${t}`}
                    title="移除标签"
                    onClick={() =>
                      setTags((prev) => prev.filter((x) => x !== t))
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="compose-recommend">
              <span className="compose-tax-label">推荐标签（点击添加）</span>
              <div className="compose-tax-row">
                {recommendTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="compose-chip"
                    disabled={editorLocked}
                    onClick={() => addTagName(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <input
              className="compose-tag-input"
              value={tagDraft}
              maxLength={TAG_MAX_CHARS}
              placeholder="添加标签..."
              disabled={editorLocked}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (addTagName(tagDraft)) setTagDraft("");
                }
              }}
            />
            <div className="compose-panel-actions">
              <button type="button" className="btn ghost" onClick={closeToolPanel}>
                关闭
              </button>
              <button
                type="button"
                className="btn"
                disabled={editorLocked}
                onClick={() => {
                  if (addTagName(tagDraft)) setTagDraft("");
                }}
              >
                添加 {boardTagUsedCount(board, tags)}/{BOARD_TAG_MAX_COUNT}
              </button>
            </div>
          </div>
        ) : null}

        {!toolPanel && !(keyboardOpen && !wideLayout) ? (
          <div className={`compose-tool-rail${wideLayout ? " wide" : ""}`}>
            <button type="button" onClick={() => openToolPanel("format")}><IconFormatAa />格式</button>
            <button type="button" onClick={() => quillRef.current?.pickImage?.()}><IconImage />图片</button>
            {kind === "insight" && !isChapter ? (
              <button type="button" onClick={() => openToolPanel("board")}><IconSend />版面</button>
            ) : null}
            {kind === "insight" && !isChapter ? (
              <button type="button" onClick={() => openToolPanel("chapters")}><IconChapters />章节</button>
            ) : null}
            {kind === "practice" ? (
              <button type="button" onClick={() => openToolPanel("schedule")}><IconSchedule />排期</button>
            ) : null}
            <button type="button" onClick={() => openToolPanel("voice")}><IconMic />语音</button>
          </div>
        ) : null}

      </div>

      {(!toolPanel || wideLayout) && !(keyboardOpen && !toolPanel) ? (
      <div className="note-editor-dock" role="toolbar" aria-label="编辑操作">
        <div className="note-editor-dock-inner">
          {!isChapter && kind !== "practice" ? (
            <button
              className="btn ghost"
              type="button"
              disabled={busy || aiBusy || !onForkToKind}
              onClick={() => {
                const ops = quillRef.current?.getOps?.() ?? bodyOps;
                const stored =
                  ops != null
                    ? bodyToStorage(ops)
                    : String(bodySeed || "") ||
                      bodyToStorage([{ insert: "\n" }]);
                onForkToKind?.({
                  kind: "practice",
                  title,
                  body: stored,
                  format: kStoredQuill,
                  coverUrl: String(coverUrl || "").trim(),
                  coverFile: coverLocalFile || null,
                });
              }}
            >
              <IconSchedule size={16} /> 排期
            </button>
          ) : null}
          {!isChapter && kind !== "insight" ? (
            <button
              className="btn ghost"
              type="button"
              disabled={busy || aiBusy || !onForkToKind}
              onClick={() => {
                const ops = quillRef.current?.getOps?.() ?? bodyOps;
                const stored =
                  ops != null
                    ? bodyToStorage(ops)
                    : String(bodySeed || "") ||
                      bodyToStorage([{ insert: "\n" }]);
                onForkToKind?.({
                  kind: "insight",
                  title,
                  body: stored,
                  format: kStoredQuill,
                  coverUrl: String(coverUrl || "").trim(),
                  coverFile: coverLocalFile || null,
                });
              }}
            >
              <IconSend size={16} /> 发文
            </button>
          ) : null}
          <div className="note-editor-dock-spacer" />
          {(kind === "insight" || kind === "practice") && !isChapter ? (
            <button
              className="btn ghost"
              type="button"
              disabled={busy || aiBusy}
              onClick={() => handleSave({ stash: true }).catch(() => {})}
            >
              {stashBusy
                ? "保存中"
                : !note?.id || note?.inPool
                  ? "暂存念池"
                  : "放入念池"}
            </button>
          ) : null}
          {kind === "insight" ? (
            <button
              className="btn ghost"
              type="button"
              disabled={busy || aiBusy}
              onClick={() => {
                const ops = quillRef.current?.getOps?.() ?? bodyOps;
                const stored =
                  ops != null
                    ? bodyToStorage(ops)
                    : String(bodySeed || "") ||
                      bodyToStorage([{ insert: "\n" }]);
                const resolved = resolveNoteTitleForSave({
                  kind: "insight",
                  title,
                  body: stored,
                  format: kStoredQuill,
                });
                setPreviewPayload({
                  title: resolved || String(title || "").trim() || "文章",
                  body: stored,
                  coverUrl: coverLocalPreviewUrl
                    ? coverLocalPreviewUrl
                    : String(coverUrl || "").trim(),
                  coverIsLocal: Boolean(coverLocalPreviewUrl),
                });
                setPreviewOpen(true);
              }}
            >
              预览
            </button>
          ) : null}
          <button
            className="btn"
            type="button"
            disabled={busy || aiBusy}
            onClick={() => handleSave().catch(() => {})}
          >
            {busy && !stashBusy ? busyLabel(kind) : action}
          </button>
        </div>
      </div>
      ) : null}
      </div>

      {busy ? (
        <div className="memo-busy-backdrop" role="alert" aria-busy="true">
          <div className="memo-busy-dialog">
            <div className="memo-busy-spinner" />
            <span>{busyMessage || busyLabel(kind)}</span>
          </div>
        </div>
      ) : null}

      <PracticeScopeDialog
        open={Boolean(scopeAsk)}
        title={scopeAsk?.title || "保存周期践行"}
        message={scopeAsk?.message}
        onCancel={() => {
          scopeAsk?.resolve?.(null);
          setScopeAsk(null);
        }}
        onPick={(scope) => {
          scopeAsk?.resolve?.(scope);
          setScopeAsk(null);
        }}
      />

      {tagAskOpen ? (
        <div
          className="leave-dialog-backdrop"
          role="presentation"
          onClick={() => setTagAskOpen(false)}
        >
          <div
            className="leave-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="添加标签"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>添加标签</h3>
            <input
              value={tagDraft}
              maxLength={TAG_MAX_CHARS}
              placeholder="填写标签名，不能有空格"
              autoFocus
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const err = tagNameError(tagDraft);
                  if (err) {
                    toast?.(err);
                    return;
                  }
                  const name = normalizeTagName(tagDraft);
                  if (tags.some((t) => t.toLowerCase() === name.toLowerCase())) {
                    toast?.("这个标签已经加过了");
                    return;
                  }
                  if (boardTagUsedCount(board, [...tags, name]) > BOARD_TAG_MAX_COUNT) {
                    toast?.(`版面和标签合计最多 ${BOARD_TAG_MAX_COUNT} 个`);
                    return;
                  }
                  setTags((prev) => [...prev, name]);
                  setTagAskOpen(false);
                }
              }}
            />
            <div className="leave-dialog-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const err = tagNameError(tagDraft);
                  if (err) {
                    toast?.(err);
                    return;
                  }
                  const name = normalizeTagName(tagDraft);
                  if (tags.some((t) => t.toLowerCase() === name.toLowerCase())) {
                    toast?.("这个标签已经加过了");
                    return;
                  }
                  if (boardTagUsedCount(board, [...tags, name]) > BOARD_TAG_MAX_COUNT) {
                    toast?.(`版面和标签合计最多 ${BOARD_TAG_MAX_COUNT} 个`);
                    return;
                  }
                  setTags((prev) => [...prev, name]);
                  setTagAskOpen(false);
                }}
              >
                添加
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setTagAskOpen(false)}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {previewOpen && previewPayload ? (
        <div
          className="article-preview-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="文章预览"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="article-preview-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="article-preview-head">
              <strong>预览（发布后效果）</strong>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setPreviewOpen(false)}
              >
                关闭
              </button>
            </div>
            <div className="article-preview-body reader">
              {previewPayload.coverUrl ? (
                <div className="reader-cover">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={
                      previewPayload.coverIsLocal
                        ? previewPayload.coverUrl
                        : mediaDisplayUrl(previewPayload.coverUrl)
                    }
                    alt=""
                  />
                </div>
              ) : null}
              <h1 className="article-preview-title">{previewPayload.title}</h1>
              <QuillBodyView
                body={previewPayload.body}
                format={kStoredQuill}
                emptyText="（正文为空）"
              />
            </div>
          </div>
        </div>
      ) : null}

      {AI_ASSISTANT_ENABLED ? (
        <aside className="note-editor-aside">
          <NoteAiPanel
            refKey={aiRefKey}
            expanded
            sideLayout
            getDraft={getDraft}
            applyTools={applyTools}
            toast={toast}
            onBusyChange={setAiBusy}
          />
        </aside>
      ) : null}
    </div>
  );
});

export default NoteEditor;
