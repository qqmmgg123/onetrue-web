/** 践行风格色（清新淡雅）— 与 App practice_style_color.dart 对齐；列表/日历同款浅底色边深字 */

export const PRACTICE_STYLE_SWATCHES = [
  { hex: "", name: "默认", pinyin: "moren" },
  { hex: "#E4A8A8", name: "藕荷", pinyin: "ouhe" },
  { hex: "#F0C2A2", name: "桃红", pinyin: "taohong" },
  { hex: "#E8C07D", name: "缃色", pinyin: "xiangse" },
  { hex: "#C5D3A5", name: "松花", pinyin: "songhua" },
  { hex: "#A8C5B0", name: "竹青", pinyin: "zhuqing" },
  { hex: "#9BBFBF", name: "青碧", pinyin: "qingbi" },
  { hex: "#A7C4D9", name: "月白", pinyin: "yuebai" },
  { hex: "#A9B4D0", name: "雨蓝", pinyin: "yulan" },
  { hex: "#B7A8C9", name: "丁香", pinyin: "dingxiang" },
  { hex: "#C9B0BE", name: "紫苑", pinyin: "ziyuan" },
  { hex: "#CDB5A7", name: "茶色", pinyin: "chase" },
  { hex: "#B8B2A6", name: "艾灰", pinyin: "aihui" },
];

export function normalizePracticeStyleColor(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/^#?([0-9A-Fa-f]{6})$/);
  if (!m) return "";
  return `#${m[1].toUpperCase()}`;
}

function parseHex(raw) {
  const hex = normalizePracticeStyleColor(raw);
  if (!hex) return null;
  const n = parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return null;
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
    hex,
  };
}

function relLum({ r, g, b }) {
  const lin = (ch) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function mix(a, b, t) {
  const u = Math.max(0, Math.min(1, t));
  const ch = (x, y) => Math.round(x + (y - x) * u);
  return {
    r: ch(a.r, b.r),
    g: ch(a.g, b.g),
    b: ch(a.b, b.b),
  };
}

function css({ r, g, b }) {
  return `rgb(${r}, ${g}, ${b})`;
}

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

function inkFromAccent(accent) {
  let ink = { ...accent };
  let guard = 0;
  while (relLum(ink) > 0.28 && guard < 8) {
    ink = mix(ink, BLACK, 0.18);
    guard += 1;
  }
  if (relLum(ink) > 0.35) ink = mix(ink, BLACK, 0.25);
  return ink;
}

/**
 * @returns {{
 *  accent: string, text: string, mutedText: string,
 *  border: string, background: string,
 *  calFill: string, calText: string, calBorder: string,
 *  isDefault: boolean,
 *  cssVars: Record<string,string>
 * }}
 */
export function resolvePracticeStyle(styleColor, { done = false } = {}) {
  const parsed = parseHex(styleColor);
  if (!parsed) {
    if (done) {
      return {
        accent: "#9A9A9A",
        text: "#9A9A9A",
        mutedText: "#9A9A9A",
        border: "#E5E5E5",
        background: "#F3F3F3",
        calFill: "#F3F3F3",
        calText: "#9A9A9A",
        calBorder: "#E5E5E5",
        isDefault: true,
        cssVars: {},
      };
    }
    return {
      accent: "#1A1A1A",
      text: "#1A1A1A",
      mutedText: "#6B6B6B",
      border: "#DDDDDD",
      background: "#FFFFFF",
      calFill: "#FFFFFF",
      calText: "#1A1A1A",
      calBorder: "#DDDDDD",
      isDefault: true,
      cssVars: {},
    };
  }

  const accent = { r: parsed.r, g: parsed.g, b: parsed.b };
  const bg = mix(WHITE, accent, done ? 0.1 : 0.18);
  const border = mix(WHITE, mix(accent, BLACK, 0.22), done ? 0.28 : 0.48);
  const textRgb = done
    ? mix(inkFromAccent(accent), WHITE, 0.35)
    : inkFromAccent(accent);
  const muted = mix(textRgb, bg, done ? 0.45 : 0.32);

  const tokens = done
    ? {
        accent: css(muted),
        text: css(muted),
        mutedText: css(muted),
        border: css(mix(WHITE, accent, 0.22)),
        background: css(mix({ r: 245, g: 245, b: 245 }, accent, 0.08)),
        calFill: css(mix({ r: 245, g: 245, b: 245 }, accent, 0.08)),
        calText: css(muted),
        calBorder: css(mix(WHITE, accent, 0.22)),
        isDefault: false,
      }
    : {
        accent: css(accent),
        text: css(textRgb),
        mutedText: css(muted),
        border: css(border),
        background: css(bg),
        calFill: css(bg),
        calText: css(textRgb),
        calBorder: css(border),
        isDefault: false,
      };

  tokens.cssVars = {
    "--practice-accent": tokens.accent,
    "--practice-text": tokens.text,
    "--practice-muted": tokens.mutedText,
    "--practice-border": tokens.border,
    "--practice-bg": tokens.background,
    "--practice-cal-fill": tokens.calFill,
    "--practice-cal-text": tokens.calText,
    "--practice-cal-border": tokens.calBorder,
  };
  return tokens;
}
