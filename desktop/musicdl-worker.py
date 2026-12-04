"""Resolve the exact selected song with musicdl; stdout is a private JSON pipe."""
import contextlib
import json
import os
import sys
import traceback

CLIENTS = {'kg': 'KugouMusicClient', 'wy': 'NeteaseMusicClient', 'tx': 'QQMusicClient', 'mg': 'MiguMusicClient', 'qishui': 'SodaMusicClient'}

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
        songs = client.search(keyword=(title+' '+artist).strip(), num_threadings=1, request_overrides=request_overrides)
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

if __name__ == '__main__':
    try:
        request = json.loads(sys.stdin.read(8192))
        with open(os.devnull, 'w', encoding='utf-8') as quiet:
            with contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
                result = run(request)
    except Exception as error:
        result = {'error': 'musicdl_request_failed', 'errorType': type(error).__name__,
                  'frames': [{'file': os.path.basename(f.filename), 'line': f.lineno, 'function': f.name}
                             for f in traceback.extract_tb(error.__traceback__)[-5:]]}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
