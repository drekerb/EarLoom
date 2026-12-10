// 三个新增下载引擎共用的曲目匹配与规范化工具。
// 目标：按“标题 + 歌手”在目标平台找到同一首歌，避免把翻唱/同名改版当成原曲。

const bracketed = /[（(【\[][^）)】\]]{0,24}[）)】\]]/g;

export function normText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(bracketed, ' ')
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

function primaryArtist(value) {
  return String(value ?? '').split(/[\/、,&，；;]|feat\.|ft\./i)[0] || '';
}

export function sameSong(original, candidate) {
  if (!original || !candidate) return false;
  const titleA = normText(original.title);
  const titleB = normText(candidate.title);
  if (!titleA || !titleB) return false;
  const titleOk = titleA === titleB || (titleA.length >= 4 && (titleA.includes(titleB) || titleB.includes(titleA)));
  const artistA = normText(primaryArtist(original.artist));
  const artistB = normText(primaryArtist(candidate.artist));
  const artistOk = !artistA || !artistB || artistA.includes(artistB) || artistB.includes(artistA);
  return titleOk && artistOk;
}

export function pickSameSong(original, candidates) {
  for (const candidate of candidates || []) if (sameSong(original, candidate)) return candidate;
  return null;
}

export function matchFailure(original, platformName) {
  return Object.assign(
    new Error(`未在${platformName}找到「${String(original?.title || '')}${original?.artist ? ' - ' + original.artist : ''}」的同一首歌；不会用翻唱或同名改版顶替`),
    {status: 422, kind: 'no_match'},
  );
}

export function buildSearchKeyword(track) {
  const title = String(track?.title || '').replace(bracketed, ' ').trim();
  const artist = String(primaryArtist(track?.artist || '')).trim();
  return [title, artist].filter(Boolean).join(' ').slice(0, 120);
}

// 统一的拿到的封面/歌词附加信息形状。
export function normalizeTrack(track, platform, idFor) {
  const rid = String(track?.rid || track?.id || '');
  return {
    id: `online-${idFor(platform + ':' + rid)}`,
    rid,
    source: platform,
    online: true,
    title: String(track.title || ''),
    artist: String(track.artist || ''),
    album: String(track.album || ''),
    image: /^https:\/\//i.test(track.image || '') ? track.image : '',
    catalogDuration: Number(track.duration) || 0,
    duration: 0,
    ext: track.ext || '.mp3',
    bytes: 0,
    cover: '',
    hasLyrics: false,
    playbackMode: 'full',
  };
}
