// js/ui/videoModal.js

export const NO_VIDEO_ICON = 'img/favicon/novideo.webp';

export function getVideoIcon(url) {
  if (!url || url === '-') return NO_VIDEO_ICON;

  let hostname;

  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch (e) {
    return NO_VIDEO_ICON;
  }

  if (
    hostname === 'youtube.com' ||
    hostname.endsWith('.youtube.com') ||
    hostname === 'youtu.be' ||
    hostname === 'archive.org' ||
    hostname.endsWith('.archive.org')
  ) return 'img/favicon/youtube.webp';

  if (
    hostname === 'dropbox.com' ||
    hostname.endsWith('.dropbox.com') ||
    hostname === 'dropboxusercontent.com' ||
    hostname.endsWith('.dropboxusercontent.com')
  ) return 'img/favicon/dropbox.webp';

  if (
    hostname === 'x.com' ||
    hostname.endsWith('.x.com') ||
    hostname === 'twitter.com' ||
    hostname.endsWith('.twitter.com') ||
    hostname.endsWith('.twimg.com')
  ) return 'img/favicon/x.webp';

  if (hostname === 'd.kuku.lu') {
    return 'img/favicon/filenow.webp';
  }

  if (
    hostname === 'discord.com' ||
    hostname.endsWith('.discord.com') ||
    hostname === 'discordapp.com' ||
    hostname.endsWith('.discordapp.com') ||
    hostname === 'discordapp.net' ||          // media.discordapp.net
    hostname.endsWith('.discordapp.net')
  ) return 'img/favicon/discord.webp';

  if (
    hostname === 'twitch.tv' ||
    hostname.endsWith('.twitch.tv') ||
    hostname === 'twitch.com' ||
    hostname.endsWith('.twitch.com')
  ) return 'img/favicon/twitch.webp';

  return NO_VIDEO_ICON;
}

// twimg(pbs.twimg.com / video.twimg.com)の直リンクはモーダルで再生する。
// x.com / twitter.com のツイートURLは従来どおり別タブで開く。
export function isTwimgUrl(url) {
  return typeof url === 'string' &&
    url.toLowerCase().includes('twimg');
}

// Dropbox の直リンクを判定する。
export function isDropboxUrl(url) {
  return typeof url === 'string' &&
    url.toLowerCase().includes('dropbox');
}

// TwitchのVOD URLから動画IDを取得する。
export function getTwitchVideoId(url) {
  if (typeof url !== 'string') return null;

  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    if (
      hostname !== 'twitch.tv' &&
      !hostname.endsWith('.twitch.tv') &&
      hostname !== 'twitch.com' &&
      !hostname.endsWith('.twitch.com')
    ) return null;

    const match = parsed.pathname.match(/^\/videos\/(\d+)/i);
    return match ? match[1] : null;
  } catch (e) {
    return null;
  }
}

// モーダルで扱うアイコンかどうかを判定する。
export function isModalVideoIcon(iconSrc, url) {
  return iconSrc.includes('youtube.webp') ||
         iconSrc.includes('discord.webp') ||
         iconSrc.includes('filenow.webp') ||
         iconSrc.includes('dropbox.webp') ||
         iconSrc.includes('twitch.webp') ||
         isTwimgUrl(url);
}

export function openVideoModal(url) {
  const youtubeFrame = document.getElementById('youtube-frame');
  const modalImage = document.getElementById('modal-image');
  const modalVideo = document.getElementById('modal-video');
  const videoModal = document.getElementById('video-modal');

  // 前回のフォールバック用ハンドラを解除
  modalVideo.onerror = null;
  modalImage.onerror = null;

  youtubeFrame.style.display = 'none';
  youtubeFrame.src = "";

  modalImage.style.display = 'none';
  modalImage.src = "";

  modalVideo.style.display = 'none';
  modalVideo.src = "";

  // Archive
  if (url.toLowerCase().includes('archive')) {
    modalVideo.src = url;
    modalVideo.style.display = 'block';
    videoModal.classList.add('visible');
    return;
  }

  // twimg
  if (isTwimgUrl(url)) {
    const isImage =
      /\.(jpe?g|png|gif|webp)(\?|$)/i.test(url) ||
      /[?&]format=(jpe?g|png|gif|webp)/i.test(url);

    if (isImage) {
      modalImage.src = url;
      modalImage.style.display = 'block';
    } else {
      youtubeFrame.src = url;
      youtubeFrame.style.display = 'block';
    }

    videoModal.classList.add('visible');
    return;
  }

  // Dropbox
  if (isDropboxUrl(url)) {
    const openInTab = () => {
      modalImage.onerror = null;
      closeVideoModal();
      window.open(url, '_blank');
    };

    const showImage = () => {
      modalVideo.onerror = null;
      modalVideo.pause();
      modalVideo.removeAttribute('src');
      modalVideo.style.display = 'none';

      modalImage.onerror = openInTab;
      modalImage.src = url;
      modalImage.style.display = 'block';
    };

    if (/\.(jpe?g|png|gif|webp)(\?|#|$)/i.test(url)) {
      showImage();
    } else {
      modalVideo.onerror = showImage;
      modalVideo.src = url;
      modalVideo.style.display = 'block';
    }

    videoModal.classList.add('visible');
    return;
  }

  // Twitch VOD：公式埋め込みプレイヤーをモーダル内に表示
  const twitchVideoId = getTwitchVideoId(url);

  if (twitchVideoId) {
    // Twitchは埋め込み元ドメインをparentで指定する必要がある。
    // hostnameのみを使い、https:// やパスは含めない。
    const parentDomain = window.location.hostname;

    if (!parentDomain) {
      window.open(url, '_blank');
      return;
    }

    const twitchParams = new URLSearchParams({
      video: twitchVideoId,
      parent: parentDomain,
      autoplay: 'false'
    });

    youtubeFrame.src =
      `https://player.twitch.tv/?${twitchParams.toString()}`;

    youtubeFrame.title = 'Twitch video player';
    youtubeFrame.allow = 'autoplay; fullscreen';
    youtubeFrame.allowFullscreen = true;
    youtubeFrame.style.display = 'block';

    videoModal.classList.add('visible');
    return;
  }

  // YouTube
  let vid = null;

  try {
    const u = new URL(url);

    if (u.hostname === 'youtu.be') {
      vid = u.pathname.slice(1);
    } else if (u.hostname.includes('youtube')) {
      vid = u.searchParams.get('v');

      if (!vid) {
        const shortsMatch =
          u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]+)/);

        if (shortsMatch) {
          vid = shortsMatch[1];
        }
      }
    }
  } catch (e) {}

  if (vid) {
    youtubeFrame.src =
      `https://www.youtube.com/embed/${vid}?autoplay=1`;

    youtubeFrame.style.display = 'block';
    videoModal.classList.add('visible');
    return;
  }

  // 直接動画URL
  if (url.match(/\.(mp4|webm|mov|mkv)(\?.*)?$/i)) {
    modalVideo.src = url;
    modalVideo.style.display = 'block';
    videoModal.classList.add('visible');
    return;
  }

  // Discord画像・一般画像
  if (
    url.includes('cdn.discordapp.com') ||
    url.includes('media.discordapp.net') ||
    url.match(/\.(jpeg|jpg|gif|png|webp)(\?.*)?$/i)
  ) {
    modalImage.src = url;
    modalImage.style.display = 'block';
    videoModal.classList.add('visible');
    return;
  }

  // その他は別タブ
  window.open(url, '_blank');
}

export function closeVideoModal() {
  const videoModal =
    document.getElementById('video-modal');

  videoModal.classList.remove('visible');

  setTimeout(() => {
    document.getElementById('youtube-frame').src = "";

    const mi =
      document.getElementById('modal-image');

    mi.onerror = null;
    mi.src = "";

    const mv =
      document.getElementById('modal-video');

    mv.onerror = null;
    mv.pause();
    mv.src = "";
  }, 300);
}

export function initVideoModalEvents() {
  const videoModal =
    document.getElementById('video-modal');

  videoModal.addEventListener(
    'click',
    closeVideoModal
  );

  videoModal
    .querySelector('.modal-content')
    .addEventListener('click', (e) => {
      e.stopPropagation();
    });

  videoModal
    .querySelector('.close-modal-btn')
    .addEventListener('click', closeVideoModal);
}
