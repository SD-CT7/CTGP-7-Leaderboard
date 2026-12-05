import { state } from '../state.js';
import { RAW_CSV_DATA, GLITCH_COURSES } from '../data/courses.js';
import { escapeAttr, getCourseKey } from '../utils/dom.js';
import { FLAG_BASE_URL } from '../config.js';
import { countryMatchesFilter } from './filter.js';
import { getVideoIcon, isModalVideoIcon, NO_VIDEO_ICON } from '../ui/videoModal.js';
import { getRankImageSrc } from '../utils/dom.js';
import { openCategoryPicker } from '../ui/categoryPicker.js';
import { initHistory, resetHistory, autoOpenHistoryIfCurrentEmpty } from './history.js';
import { needsFullUrl } from '../data/videoUrl.js';

export function switchCategory(cat) {
  if (state.allCategoryData[cat]) {
    state.currentCategory = cat;
    state.globalRankingData = state.allCategoryData[cat];
    if (state.currentSelectedCourse) { resetHistory(); renderRankingList(); autoOpenHistoryIfCurrentEmpty(); }
  } else {
    console.warn("Data not ready for " + cat);
  }
}

// ミッションのコースはカテゴリ選択に含めず、常に Mission のデータを使う
function getCourseData(c) {
  return c.mission ? (state.allCategoryData['Mission'] || {}) : state.globalRankingData;
}

export function showRankingScreen(c) {
  // カード画面のスクロール位置を記憶する(非表示にするとページが短くなり位置が失われるため)。
  // すでにカード画面が隠れている場合(ランキング表示中に別コースへ飛ぶ場合)は上書きしない。
  const cupScreen = document.getElementById('cup-select-screen');
  if (!cupScreen.classList.contains('hidden')) {
    state.cupScrollY = window.scrollY;
  }

  state.currentSelectedCourse = c;
  state.currentTire = 'without';
  state.isGlitch = false;
  state.isReadMoreExpanded = false;
  resetHistory();
  updateToggleUI();

  document.body.classList.remove('mode-expanded');
  document.getElementById('cup-select-screen').classList.add('hidden');
  document.getElementById('ranking-screen').classList.remove('hidden');
  document.getElementById('ranking-course-title').innerText = c.mission ? `${c.label} ${c.name}` : c.name;

  const glitchBtn = document.getElementById('glitch-btn');
  glitchBtn.classList.toggle('hidden', c.mission || !GLITCH_COURSES.includes(c.name));
  // ミッションにはカテゴリの切り替えが無いので、ランキング画面のカテゴリボタンを隠す
  document.querySelector('#ranking-screen .category-btn').classList.toggle('hidden', !!c.mission);

  renderRankingList();
  autoOpenHistoryIfCurrentEmpty();
  window.scrollTo(0, 0);
}

export function goBackToCups() {
  document.getElementById('ranking-screen').classList.add('hidden');
  document.getElementById('cup-select-screen').classList.remove('hidden');
  state.currentSelectedCourse = null;
  document.querySelector('#ranking-screen .category-btn').classList.remove('hidden');
  // 記憶しておいたスクロール位置を復元する(展開カードの位置計算もこの位置が前提)
  window.scrollTo(0, state.cupScrollY || 0);
  if (state.activeCard) document.body.classList.add('mode-expanded');
}

// タイヤ切替機能は一時無効化中(復活時はコメントを外す)
// export function toggleMode() {
//   state.currentTire = (state.currentTire === 'without') ? 'dekatire' : 'without';
//   updateToggleUI();
//   renderRankingList();
// }

export function toggleGlitchMode() {
  state.isGlitch = !state.isGlitch;
  resetHistory();
  updateToggleUI();
  renderRankingList();
  autoOpenHistoryIfCurrentEmpty();
}

export function toggleReadMore() {
  state.isReadMoreExpanded = true;
  renderRankingList();
}

function updateToggleUI() {
  const btnGlitch = document.getElementById('glitch-btn');

  btnGlitch.classList.remove('active');

  if (state.isGlitch) btnGlitch.classList.add('active');
}

function updateObsoleteNote(data) {
  const el = document.getElementById('obsolete-note');
  if (el) el.classList.toggle('hidden', !data.some(d => d.isObsolete));
}

export function renderRankingList() {
  const listEl = document.getElementById('rankingList');
  listEl.innerHTML = '';

  let key = getCourseKey(state.currentSelectedCourse);
  if (state.isGlitch) key += "_G";
  key = key.toLowerCase();   // General のデータは小文字キー(gcn_mushroom_city_g)で保持している

  // History: 過去バージョンを選択中は、現行データの代わりに取得済みの過去記録を表示する
  if (state.historyVersion > 0 && state.historyStatus !== 'ready') {
    const msg = state.historyStatus === 'error' ? 'Failed to load history' : 'Loading...';
    listEl.innerHTML = `<div style="text-align:center; padding:30px 0; color:#aaa; font-weight:bold;">${msg}</div>`;
    updateObsoleteNote([]);
    return;
  }

  let data = state.historyVersion > 0
    ? state.historyRows
    : (getCourseData(state.currentSelectedCourse)[key] ? (getCourseData(state.currentSelectedCourse)[key][state.currentTire] || []) : []);
  // is_obsolete が TRUE の記録が1件でもあれば、赤字の注意書きを表示する
  updateObsoleteNote(data);
  // 国は players テーブル由来の辞書を優先し、無ければ記録行の値を使う
  const countryOf = (d) => state.globalPlayerCountryMap[d.name] || d.country;
  data = data.filter(d => countryMatchesFilter(countryOf(d)));

  const displayCount = state.isReadMoreExpanded ? data.length : 8;

  for (let i = 0; i < displayCount; i++) {
    const d = data[i] || (i < 8 ? { rank: i+1, name: "---", time: "--:--", video: "-", country: "-" } : null);
    if (!d) continue;

    const row = document.createElement('div');
    row.className = `rank-row ${d.rank === 1 ? 'rank-1st' : ''} animate-slide-in`;
    row.style.animationDelay = `${(i+1)*0.04}s`;

    const iconSrc = getVideoIcon(d.video);
   
    const hasVid = d.video !== '-' &&
               d.video !== '' &&
               iconSrc !== NO_VIDEO_ICON;

    let flagHtml = '';
    const dCountry = countryOf(d);
    if (dCountry && dCountry !== '-') {
      const countryCode = dCountry.toLowerCase();
      flagHtml = `<img src="${countryCode === 'scotland' ? 'img/flag/scotland.webp' : `${FLAG_BASE_URL}${countryCode}.svg`}" onerror="this.style.visibility='hidden'">`;
    }
    const nameHtml = d.name !== '---' ? `<a href="/player/${encodeURIComponent(d.name)}" class="name-link" data-player="${escapeAttr(d.name)}">${d.name}</a>` : d.name;
    // 署名なしの Discord リンクは、クリック時に最新の URL を取得する(main.js / videoUrl.js)
    const lazyAttr = (hasVid && d.trackName && needsFullUrl(d.video))
      ? ` data-vtrack="${escapeAttr(d.trackName)}" data-vplayer="${escapeAttr(d.name)}"` : '';
    const timeHtml = hasVid ? `<a href="${escapeAttr(d.video)}" target="_blank" class="time-link"${lazyAttr}>${d.time}</a>` : d.time;
    let rankContent;
    if (d.rank <= 8) {
      rankContent = `<img src="${getRankImageSrc(d.rank)}" onerror="this.style.display='none';this.parentElement.innerText='${d.rank}'">`;
    } else {
      rankContent = `<span style="font-size:1.5rem;font-weight:bold;">${d.rank}</span>`;
    }
    const isModalTarget = isModalVideoIcon(iconSrc, d.video);

    const iconHtml = hasVid
      ? (isModalTarget
        ? `<div class="video-icon" data-video-url="${escapeAttr(d.video)}"${lazyAttr} style="cursor:pointer"><img src="${iconSrc}"></div>`
        : `<a href="${escapeAttr(d.video)}" target="_blank"><img src="${iconSrc}"></a>`)
      : `<div class="no-link"><img src="${NO_VIDEO_ICON}"></div>`;
    row.innerHTML = `<div class="section col-rank">${rankContent}</div><div class="section col-name">${nameHtml}</div><div class="section col-time">${timeHtml}</div><div class="section col-icon">${iconHtml}</div><div class="section col-flag">${flagHtml}</div>`;
    listEl.appendChild(row);
  }

  if (!state.isReadMoreExpanded && data.length > 8) {
    const btn = document.createElement('div');
    btn.className = 'read-more-btn animate-slide-in';
    btn.innerText = '▼ Load more ▼';
    btn.onclick = toggleReadMore;
    listEl.appendChild(btn);
  }
}

export function initRankingEvents() {
  initHistory(renderRankingList);
  document.querySelector('#ranking-screen .back-btn').addEventListener('click', goBackToCups);
  // document.querySelector('#ranking-screen .mode-toggle').addEventListener('click', toggleMode);
  document.getElementById('glitch-btn').addEventListener('click', toggleGlitchMode);
  document.querySelector('#ranking-screen .earth-btn').addEventListener('click', () => window.dispatchEvent(new CustomEvent('open-country-filter')));
  document.querySelector('#ranking-screen .category-btn').addEventListener('click', () => openCategoryPicker(state.currentCategory, switchCategory));
}
