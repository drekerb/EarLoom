"""Resolve the exact selected song with musicdl; stdout is a private JSON pipe."""
import contextlib
import json
import os
import sys
import time
import traceback

CLIENTS = {
    'kg': 'KugouMusicClient', 'wy': 'NeteaseMusicClient', 'tx': 'QQMusicClient',
    'mg': 'MiguMusicClient', 'qishui': 'SodaMusicClient',
    'kw': 'KuwoMusicClient', 'fivesing': 'FiveSingMusicClient', 'audius': 'AudiusMusicClient',
    'jiosaavn': 'JioSaavnMusicClient', 'jamendo': 'JamendoMusicClient',
}

def run(data):
    track = data['track']
    source = track.get('source')
    if source not in CLIENTS or track.get('mediaKind') == 'video':
        return {'error': 'unsupported_source'}
    from musicdl.modules import sources
    client = getattr(sources, CLIENTS[source])(
        work_dir=data['workDir'], disable_print=True, auto_set_proxies=False,
        max_retries=1, search_size_per_source=5, search_size_per_page=5,
    )
    rid = str(track.get('rid', '')).casefold()
    title = str(track.get('title', ''))[:160]
    artist = str(track.get('artist', ''))[:160]
    from musicdl.modules.utils import SongInfo
    def contains_id(value, depth=0):
        if depth > 8:
            return False
        if isinstance(value, dict):
            return any(contains_id(v, depth+1) for v in value.values())
        if isinstance(value, list):
            return any(contains_id(v, depth+1) for v in value)
        return isinstance(value, (str, int)) and str(value).casefold() == rid
    # Skip resolving unrelated search hits; final SongInfo identity is checked again below.
    for name in dir(client):
        if not name.startswith('_parsewith'):
            continue
        original = getattr(client, name)
        if not callable(original):
            continue
        def selected_only(*args, _original=original, **kwargs):
            record = kwargs.get('search_result', args[0] if args else None)
            if not contains_id(record):
                return SongInfo(source=client.source)
            return _original(*args, **kwargs)
        setattr(client, name, selected_only)
    require_lossless = data.get("level") == "lossless"
    def is_playable(song):
        return (str(song.identifier).casefold() == rid and song.with_valid_download_url
                and song.protocol == 'HTTP' and not song.raw_data.get('play_auth')
                and not song.raw_data.get('ekey') and isinstance(song.download_url, str)
                and (not require_lossless or str(song.ext).lower() == "flac"))

    request_overrides = {'timeout': (3, 5)}
    match = None
    if source == 'tx' and rid.isascii() and rid.isalnum():
        record = {
            'mid': str(track['rid']), 'id': track.get('platformSongId'),
            'title': title, 'singer': [{'name': artist}],
            'album': {'mid': track.get('albumId'), 'title': track.get('album')},
            'interval': track.get('duration') or 0,
        }
        fallback = client._parsewiththirdpartapis(record, request_overrides)
        if is_playable(fallback):
            match = fallback
        else:
            with contextlib.suppress(Exception):
                resolved = client._parsewithofficialapiv1(record, request_overrides=request_overrides)
                if is_playable(resolved):
                    match = resolved
    else:
        keyword = (title + ' ' + artist).strip()
        songs = client.search(keyword=keyword, num_threadings=1, request_overrides=request_overrides)
        match = next((s for s in songs if is_playable(s)), None)
        if match is None and artist:
            songs = client.search(keyword=title.strip(), num_threadings=1, request_overrides=request_overrides)
            match = next((s for s in songs if is_playable(s)), None)
        if match is None and source == 'kg' and len(rid) == 32 and all(c in '0123456789abcdef' for c in rid):
            record = {
                'FileHash': str(track['rid']), 'SongName': title, 'SingerName': artist,
                'AlbumName': track.get('album') or '', 'Duration': track.get('duration') or 0,
            }
            candidate = client._parsewiththirdpartapis(record, request_overrides)
            if is_playable(candidate):
                match = candidate
            with contextlib.suppress(Exception):
                resolved = match or client._parsewithofficialapiv1(record, request_overrides=request_overrides)
                if is_playable(resolved):
                    match = resolved
        if match is None and source == 'wy' and rid.isascii() and rid.isdecimal():
            record = {
                'id': int(rid), 'name': title, 'ar': [{'name': artist}],
                'al': {'name': track.get('album')}, 'dt': int((track.get('duration') or 0) * 1000),
            }
            with contextlib.suppress(Exception):
                candidate = client._parsewiththirdpartapis(record, request_overrides)
                if is_playable(candidate):
                    match = candidate
                else:
                    resolved = client._parsewithofficialapiv1(record, request_overrides=request_overrides)
                    if is_playable(resolved):
                        match = resolved
    if match is None:
        return {'error': 'exact_song_not_found'}
    if match.raw_data.get('play_auth') or match.raw_data.get('ekey') or match.protocol != 'HTTP':
        return {'error': 'protected_or_segmented_audio'}
    if not match.with_valid_download_url or not isinstance(match.download_url, str):
        return {'error': 'no_audio_url'}
    return {
        'rid': str(match.identifier), 'source': source,
        'url': match.download_url, 'format': str(match.ext or '').lstrip('.').lower(),
        'duration': match.duration_s, 'bytes': match.file_size_bytes,
        'lyrics': str(match.lyric or '')[:150000],
        'headers': {k: str(v) for k, v in (match.default_download_headers or {}).items()
                    if k.lower() in {'referer', 'user-agent', 'origin', 'accept'}},
    }

def search(data):
    keyword = str(data.get('keyword', '')).strip()[:160]
    if not keyword:
        return {'error': 'missing_keyword'}
    sources_list = [s for s in (data.get('sources') or list(CLIENTS.keys())) if s in CLIENTS]
    if not sources_list:
        return {'error': 'unsupported_source'}
    limit = min(8, max(1, int(data.get('limit') or 5)))
    from musicdl.modules import sources as musicdl_sources
    from concurrent.futures import ThreadPoolExecutor, as_completed

    def search_one(source):
        try:
            client = getattr(musicdl_sources, CLIENTS[source])(
                work_dir=data['workDir'], disable_print=True, auto_set_proxies=False,
                max_retries=1, search_size_per_source=limit, search_size_per_page=limit,
            )
            songs = client.search(keyword=keyword, num_threadings=1,
                                  request_overrides={'timeout': (3, 5)})
            out = []
            for song in songs:
                if not song.with_valid_download_url or song.protocol != 'HTTP' or not isinstance(song.download_url, str):
                    continue
                if song.identifier is None:
                    continue
                title = str(song.song_name or '').strip()
                if not title:
                    continue
                out.append({
                    'source': source, 'rid': str(song.identifier), 'title': title[:160],
                    'artist': str(song.singers or '').strip()[:160],
                    'album': str(song.album or '').strip()[:160],
                    'duration': int(song.duration_s or 0),
                    'image': str(song.cover_url or '').strip(),
                    'format': str(song.ext or '').lstrip('.').lower(),
                    'bytes': int(song.file_size_bytes or 0),
                })
            return out
        except Exception:
            return []

    results = []
    # budget arrives in milliseconds from Node; older callers pass seconds.
    raw_budget = float(data.get('budget') or 12000)
    seconds = raw_budget / 1000.0 if raw_budget > 60 else raw_budget
    deadline = time.monotonic() + min(20.0, max(3.0, seconds))
    by_source = {}
    pool = ThreadPoolExecutor(max_workers=min(len(sources_list), 10))
    futures = {pool.submit(search_one, source): source for source in sources_list}
    # 主源（用户日常依赖的平台）全部回来后只再等一小段宽限，其余长尾源不再拖住整体搜索。
    core = [source for source in sources_list if source in ('kg', 'wy', 'tx', 'mg', 'kw')]
    core_pending = len(core)
    core_done_at = None
    try:
        for future in as_completed(futures, timeout=max(0.1, deadline - time.monotonic())):
            source = futures[future]
            try:
                by_source[source] = future.result() or []
            except Exception:
                by_source[source] = []
            if source in core:
                core_pending -= 1
                if core_pending <= 0:
                    core_done_at = time.monotonic()
            now = time.monotonic()
            if now >= deadline:
                break
            if core_done_at is not None and now - core_done_at >= 1.2:
                break
    except Exception:
        pass
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    # 按原始源顺序合并，预算内拿到的结果一条不丢；超预算的源单独标记，不静默丢失。
    timed_out = []
    for source in sources_list:
        if source in by_source:
            results.extend(by_source[source])
        else:
            timed_out.append(source)
    seen = set()
    unique = []
    for item in results:
        key = (item['source'], item['rid'].casefold())
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return {'results': unique, 'timedOut': timed_out}

if __name__ == '__main__':
    try:
        request = json.loads(sys.stdin.read(8192))
        with open(os.devnull, 'w', encoding='utf-8') as quiet:
            with contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
                result = search(request) if request.get('op') == 'search' else run(request)
    except Exception as error:
        result = {'error': 'musicdl_request_failed', 'errorType': type(error).__name__,
                  'frames': [{'file': os.path.basename(f.filename), 'line': f.lineno, 'function': f.name}
                             for f in traceback.extract_tb(error.__traceback__)[-5:]]}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
    sys.stdout.flush()
    # 预算到点后仍可能有源线程卡在网络上；结果已写完，直接退出，避免 atexit 等待线程造成父进程 24s 超时。
    os._exit(0)
