import { restPost } from "./rest";
import {
  parseNoteTags,
  validateBoardTags,
  validateBodyLength,
  validateTitleForSave,
} from "../note-limits";

export function taxonomyFromBody(body = {}) {
  const board = String(body.board || "").trim();
  const tags = parseNoteTags(body.tags);
  const inPool = Boolean(body.inPool ?? body.in_pool);
  return { board, tags, inPool };
}

export function validateNoteWrite({
  kind,
  title,
  body,
  format,
  board,
  tags,
  publishing,
}) {
  return (
    validateTitleForSave({ kind, title, publishing }) ||
    validateBodyLength({ kind, body, format }) ||
    (kind === "insight"
      ? validateBoardTags({ board, tags, publishing })
      : "")
  );
}

export async function upsertArticleTags(tags, accessToken) {
  const names = parseNoteTags(tags);
  for (const name of names) {
    try {
      await restPost(
        "/article_tags?on_conflict=name",
        { name },
        {
          accessToken,
          prefer: "resolution=merge-duplicates,return=minimal",
        },
      );
    } catch (_) {
      // 目录表未就绪时不阻断笔记保存
    }
  }
}
