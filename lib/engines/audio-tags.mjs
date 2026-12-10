// 新增引擎下载完成后的标签写入：用 ffmpeg 无损重封装（-c copy），把标题/歌手/专辑写进容器。
// 不重新编码音频，不改变码率；写完再用 ffprobe 回读标签做校验。
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {rename, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const exec = promisify(execFile);
const bin = fileURLToPath(new URL('../../vendor/applemusic-upstream/bin/', import.meta.url));
const ffmpeg = path.join(bin, 'ffmpeg.exe');
const ffprobe = path.join(bin, 'ffprobe.exe');

function containerFor(format) {
  if (format === 'mp3') return {args: ['-f', 'mp3', '-id3v2_version', '3', '-write_id3v1', '1'], ext: '.mp3'};
  if (format === 'flac') return {args: ['-f', 'flac'], ext: '.flac'};
  if (format === 'm4a' || format === 'mp4' || format === 'aac') return {args: ['-f', 'mp4', '-movflags', '+faststart'], ext: '.m4a'};
  return null;
}

async function probeTags(file) {
  const {stdout} = await exec(ffprobe, ['-v', 'error', '-show_entries', 'format=duration,format_name:format_tags=title,artist,album:stream=codec_type,codec_name', '-of', 'json', file], {windowsHide: true, timeout: 20000, maxBuffer: 512 * 1024});
  const data = JSON.parse(stdout);
  const tags = data.format?.tags || {};
  return {
    tags,
    duration: Number(data.format?.duration) || 0,
    formatName: String(data.format?.format_name || ''),
    audio: (data.streams || []).find(s => s.codec_type === 'audio') || null,
  };
}

export async function embedTags(file, {title, artist, album, format} = {}) {
  const container = containerFor(String(format || '').toLowerCase());
  if (!container) return {embedded: false, reason: 'unsupported_format', tags: {}};
  if (!title && !artist && !album) return {embedded: false, reason: 'no_metadata', tags: {}};
  const output = path.join(path.dirname(file), path.basename(file, path.extname(file)) + '.tagged' + container.ext);
  const args = ['-nostdin', '-v', 'error', '-y', '-i', file, '-map', '0:a:0', '-map_metadata', '0', '-c', 'copy'];
  if (title) args.push('-metadata', 'title=' + String(title));
  if (artist) args.push('-metadata', 'artist=' + String(artist));
  if (album) args.push('-metadata', 'album=' + String(album));
  args.push('-metadata', 'encoded_by=MineLink', ...container.args, output);
  try {
    await exec(ffmpeg, args, {windowsHide: true, timeout: 30000, maxBuffer: 512 * 1024});
    const before = await probeTags(file).catch(() => null);
    const after = await probeTags(output);
    if (!after.audio) throw Object.assign(new Error('标签写入后没有音频流，已放弃覆盖'), {kind: 'tag'});
    const keep = ['title', 'artist', 'album'].filter(key => after.tags?.[key]);
    if (!keep.length) throw Object.assign(new Error('ffmpeg 未写入任何标签，已保留原文件'), {kind: 'tag'});
    if (before?.duration && after.duration && Math.abs(before.duration - after.duration) > 2) {
      throw Object.assign(new Error('标签写入后时长异常变化，已保留原文件'), {kind: 'tag'});
    }
    await rename(output, file);
    return {embedded: true, tags: after.tags, duration: after.duration, codec: after.audio.codec_name, bytes: (await stat(file)).size};
  } catch (error) {
    await rm(output, {force: true}).catch(() => {});
    throw error;
  }
}

export async function verifyTags(file, expected = {}) {
  const info = await probeTags(file);
  const tags = info.tags || {};
  const missing = ['title', 'artist', 'album'].filter(key => expected[key] && !String(tags[key] || '').trim());
  return {...info, missing};
}

// 下载落盘后统一用 ffprobe 读真实容器/编码/时长；不信任上游声明的格式。
export async function probeAudio(file) {
  return probeTags(file);
}

export default {embedTags, verifyTags, probeAudio};
