// カテゴリ選択オーバーレイ(ランキング・プレイヤープロフィール・プレイヤーランキングで共通)
let onSelect = null;

const getOverlay = () => document.getElementById('category-overlay');

function close() {
  getOverlay().classList.remove('visible');
  onSelect = null;
}

// current: 現在のカテゴリ(ハイライト用) / callback: 選択されたカテゴリ名を受け取る関数
// options.includeMission: true のときだけ Mission を選択肢に出す(プレイヤーランキング専用)
export function openCategoryPicker(current, callback, { includeMission = false } = {}) {
  onSelect = callback;
  const overlay = getOverlay();
  overlay.querySelectorAll('.category-item[data-mission-only]').forEach(item => {
    item.style.display = includeMission ? '' : 'none';
  });
  overlay.querySelectorAll('.category-item[data-cat]').forEach(item => {
    item.classList.toggle('selected', item.dataset.cat === current);
  });
  overlay.classList.add('visible');
}

export function initCategoryPicker() {
  const overlay = getOverlay();
  overlay.addEventListener('click', close);
  overlay.querySelector('.category-list').addEventListener('click', (e) => {
    e.stopPropagation();
    const item = e.target.closest('.category-item[data-cat]');
    if (!item) return;
    const cb = onSelect;
    close();
    if (cb) cb(item.dataset.cat);
  });
}
