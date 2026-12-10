/** 选图体积上限：超限直接拒绝（不在浏览器压缩；缩略图用七牛 imageView） */

export const COVER_PICK_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_PICK_MAX_BYTES = 2 * 1024 * 1024;
export const NOTE_IMAGE_PICK_MAX_BYTES = 8 * 1024 * 1024;

export function assertPickSize(file, { maxBytes, label = "图片" } = {}) {
  const size = file?.size ?? file?.byteLength ?? file?.length ?? 0;
  if (size > maxBytes) {
    const mb = maxBytes / (1024 * 1024);
    const shown = Number.isInteger(mb) ? String(mb) : mb.toFixed(1);
    throw new Error(`${label}过大，请选择不超过 ${shown}MB 的图片`);
  }
}
