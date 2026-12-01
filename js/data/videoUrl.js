// js/data/videoUrl.js
// 一覧データ(times_list ビュー)では、Discord CDN の署名(?ex=...&is=...&hm=...)を省いている。
// 署名は Worker が定期的に更新するため、動画を開く時にだけ最新の URL を 1 件取得する。
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

const DISCORD_CDN_RE = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//i;
const MEMO_MS = 5 * 60 * 1000;   // 同じ動画を続けて開く時の再取得を避ける(署名は数時間以上有効)
const memo = new Map();          // key → { url, at }

// 一覧上の URL が「署名なしに切り詰められた Discord リンク」か
export function needsFullUrl(url) {
  return typeof url === 'string' && DISCORD_CDN_RE.test(url) && !url.includes('?');
}

// 完全な URL を取得する。失敗したら null。
// times の id は同期のたびに振り直されるため、キーは (track_name, player) を使う。
export async function fetchFullVideoUrl(trackName, player) {
  const key = trackName + '\u0000' + player;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.url;

  try {
    const path = 'times?select=video&category=eq.General&version=eq.0'
      + '&track_name=eq.' + encodeURIComponent(trackName)
      + '&player=eq.' + encodeURIComponent(player)
      + '&limit=1';
    const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: { apikey: SUPABASE_KEY } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    const url = rows[0] && rows[0].video;
    if (!url || url === '-') throw new Error('no video url');
    memo.set(key, { url, at: Date.now() });
    return url;
  } catch (e) {
    console.warn('Failed to load video link', e);
    return null;
  }
}

// クリックされた要素(.video-icon / .time-link)から、開くべき URL を求める。
// data-vtrack / data-vplayer があれば最新の URL を取得し、無ければ従来どおり要素の URL を使う。
async function resolveUrl(el) {
  const track = el.dataset.vtrack;
  const player = el.dataset.vplayer;
  if (!track || !player) return el.dataset.videoUrl || el.getAttribute('href');
  return fetchFullVideoUrl(track, player);
}

// モーダルで開く(.video-icon)
export async function openVideoFromElement(el, openModal) {
  const url = await resolveUrl(el);
  if (url) openModal(url);
  else alert('Failed to load video link');
}

// 別タブで開く(.time-link)。ポップアップブロックを避けるため、タブはクリック直後に同期的に開く。
export function openLinkFromElement(el) {
  const tab = window.open('about:blank', '_blank');
  resolveUrl(el).then((url) => {
    if (!tab) return;
    if (url) { tab.opener = null; tab.location.href = url; }
    else { tab.close(); alert('Failed to load video link'); }
  });
}
