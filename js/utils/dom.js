import { RANK_EXT, RANK_IMG_BASE, FLAG_BASE_URL } from '../config.js';

export function escapeAttr(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/\"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const RANK_SUFFIX = {
  1: "st",
  2: "nd",
  3: "rd"
};

export function getRankImageSrc(rank) {
  rank = Number(rank);

  if (!Number.isInteger(rank) || rank < 1) {
    rank = 1;
  }

  const suffix = RANK_SUFFIX[rank] || "th";
  return `${RANK_IMG_BASE}${rank}${suffix}${RANK_EXT}`;
}

// 記録データ側のキー (通常コースは "NNN_" を除いたファイル名 / ミッションは course.key)
export function getCourseKey(course) {
  return course.key || course.file.substring(4);
}

export function normalizeTrackFileName(file) {
  return String(file)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, "_");
}

// カード展開時に使う中サイズ画像 (optimize_images.py で 800px に縮小したもの)
export function getTrackImageSrc(file) {
  return `img/trackImage/${normalizeTrackFileName(file)}.webp`;
}

// カード一覧で使う小サイズ画像 (optimize_images.py で 480px に縮小したもの)
export function getTrackThumbSrc(file) {
  return `img/trackThumb/${normalizeTrackFileName(file)}.webp`;
}

// 国旗の <img> を返す (国が未設定なら空文字)。ranking.js と同じ画像・フォールバックを使う
export function getFlagHtml(country, cls = '') {
  if (!country || country === '-') return '';
  const code = String(country).toLowerCase();
  const src = code === 'scotland' ? 'img/flag/scotland.webp' : `${FLAG_BASE_URL}${encodeURIComponent(code)}.svg`;
  return `<img${cls ? ` class="${cls}"` : ''} src="${src}" alt="" onerror="this.style.visibility='hidden'">`;
}
