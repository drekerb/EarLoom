"""MineLink adapter for AMDL 2.4.12. Credentials arrive via stdin, never argv/logs."""
import asyncio,json,sys,os,re
from pathlib import Path

def emit(**value):
    print('MINELINK_APPLE '+json.dumps(value,ensure_ascii=True),flush=True)

async def main():
    config=json.loads(sys.stdin.readline())
    sys.path.insert(0,config['source'])
    from amdl.core_downloader import _download_urls_async
    from amdl.enums import SongCodec,DownloadMode,SyncedLyricsFormat,CoverFormat
    def progress(completed,total):emit(type='progress',completed=completed,total=total)
    def parsing(*args,**kwargs):emit(type='phase',phase='parsing')
    def log(message):
        # Upstream logs may contain account information. Only forward known error classes.
        text=str(message).lower()
        if any(x in text for x in ['subscription','not subscribed','not active']):emit(type='hint',message='请确认 Apple Music 订阅有效且歌曲在账号地区可用')
        elif any(x in text for x in ['unauthorized','401','403','media-user-token']):emit(type='hint',message='Apple Music 授权失效或无权访问，请重新授权')
        elif 'ffmpeg' in text and any(x in text for x in ['not found','error','failed']):emit(type='hint',message='音频处理组件执行失败')
    errors=await _download_urls_async(urls=config['urls'],cookies_path=Path(config['cookies']),output_path=Path(config['output']),temp_path=Path(config['temp']),ffmpeg_path=config['ffmpeg'],codec_song=SongCodec.AAC_WEB,download_mode=DownloadMode.YTDLP,synced_lyrics_format=SyncedLyricsFormat.LRC,cover_format=CoverFormat.JPG,save_cover=config.get('saveCover',False),no_synced_lyrics=not config.get('saveLyrics',True),overwrite=False,language='zh-CN',log_callback=log,progress_callback=progress,parse_progress_callback=parsing,no_exceptions=False)
    emit(type='finished',errors=errors)

if __name__=='__main__':
    try:asyncio.run(main())
    except Exception as error:
        # Do not print the exception message: upstream authentication errors can include secrets.
        emit(type='error',error='下载器执行失败（'+type(error).__name__+'），请检查订阅、授权与歌曲地区；可重新授权后重试')
        sys.exit(1)
