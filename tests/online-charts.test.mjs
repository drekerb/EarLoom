import test from 'node:test';
import assert from 'node:assert/strict';
import {OnlineCharts} from '../lib/online-charts.mjs';
import {OnlinePlaylists} from '../lib/online-playlists.mjs';

test('NetEase chart refresh bypasses the ordinary playlist cache and keeps ranks across missing tracks', async () => {
  let published = 10;
  const music = {async json(raw) {
    const url = new URL(raw);
    if (url.pathname.endsWith('/playlist/detail')) {
      return {playlist: {name: '飙升榜', trackIds: [1, 2, published].map(id => ({id}))}};
    }
    return {songs: [published, 1].map(id => ({id, name: String(id)}))};
  }};
  const playlists = new OnlinePlaylists(music);
  const charts = new OnlineCharts(music, playlists);
  await playlists.detail('wy', '1');
  assert.deepEqual((await charts.detail('wy', '1')).tracks.map(t => [t.rank, t.rid]), [[1, '1'], [3, '10']]);
  published = 20;
  assert.deepEqual((await charts.detail('wy', '1')).tracks.map(t => [t.rank, t.rid]), [[1, '1'], [3, '20']]);
});

test('QQ chart opens the latest period and uses official numeric ranks with playable song mids', async () => {
  const music = {async json(url) {
    const {req_0} = JSON.parse(new URL(url).searchParams.get('data'));
    assert.deepEqual(req_0.param, {topid: 62, offset: 30, num: 30, period: ''});
    return {req_0: {code: 0, data: {
      data: {title: '飙升榜', totalNum: 100, period: '2026-11-19', song: [{songId: 1, rank: 31}, {songId: 2, rank: 32}]},
      songInfoList: [{id: 2, mid: 'songTwo', name: 'second'}, {id: 1, mid: 'songOne', name: 'first'}],
    }}};
  }};
  const result = await new OnlineCharts(music).detail('tx', '62', 2);
  assert.deepEqual(result.tracks.map(t => [t.rank, t.rid, t.platformSongId]), [[31, 'songOne', 1], [32, 'songTwo', 2]]);
  assert.equal(result.more, true);
  assert.equal(result.chart.updated, '2026-11-19');
});

test('KuGou detail uses the songs’ published version and preserves the track hashes', async () => {
  const music = {async json(url) {
    assert.equal(new URL(url).searchParams.get('page'), '2');
    return {
      info: {rankname: 'TOP500', rank_id_publish_date: '2026-11-18'},
      songs: {total: 60, list: [{songname: '歌曲', hash: 'hash', sqhash: 'lossless', sort: 31, rank_id_publish_date: '2026-11-19'}]},
    };
  }};
  const result = await new OnlineCharts(music).detail('kg', '8888', 2);
  assert.equal(result.chart.updated, '2026-11-19');
  assert.equal(result.tracks[0].rank, 31);
  assert.equal(result.tracks[0].qualityHashes.flac, 'lossless');
  assert.equal(result.more, false);
});
