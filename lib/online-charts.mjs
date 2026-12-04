import {catalogTrack, coverUrl} from './online-playlists.mjs';

const pageSize = 30;
const fresh = {cache: 'no-store', headers: {'Cache-Control': 'no-cache'}};
const endpoints = {
  wy: 'https://music.163.com/api/toplist/detail',
  kg: 'https://m.kugou.com/rank/list?json=true',
};
const chartId = value => /^\d{1,20}$/.test(String(value ?? ''));
const dateTime = value => Number.isFinite(value) && value > 0 && value <= 8.64e15 ? new Date(value).toISOString() : '';

export class OnlineCharts {
  constructor(music, playlists) {
    this.music = music;
    this.playlists = playlists;
    this.art = new Map();
  }

  async qq(method, param) {
    const data = JSON.stringify({req_0: {module: 'musicToplist.ToplistInfoServer', method, param}});
    const query = new URLSearchParams({format: 'json', data});
    const reply = await this.music.json('https://u.y.qq.com/cgi-bin/musicu.fcg?' + query, {
      ...fresh, headers: {...fresh.headers, Referer: 'https://y.qq.com/'},
    });
    if (reply.req_0?.code !== 0 || !reply.req_0.data) throw Error('QQ 音乐榜单暂不可用');
    return reply.req_0.data;
  }

  rememberArt(source, charts) {
    for (const chart of charts) {
      if (!chart.image) continue;
      const key = `${source}:${chart.id}`;
      this.art.delete(key);
      this.art.set(key, chart.image);
    }
    while (this.art.size > 240) this.art.delete(this.art.keys().next().value);
  }

  async list(source) {
    let charts;
    if (source === 'wy') {
      const reply = await this.music.json(endpoints.wy, fresh);
      charts = reply.list?.map(row => ({id: String(row.id), title: row.name,
        image: coverUrl(row.coverImgUrl), updated: dateTime(row.updateTime), frequency: row.updateFrequency}));
    } else if (source === 'kg') {
      const reply = await this.music.json(endpoints.kg, fresh);
      charts = reply.rank?.list?.map(row => ({id: String(row.rankid), title: row.rankname,
        image: coverUrl(row.imgurl || row.img_9), updated: row.rank_id_publish_date, frequency: row.update_frequency}));
    } else if (source === 'tx') {
      const reply = await this.qq('GetAll', {});
      charts = reply.group?.flatMap(group => (group.toplist || []).map(row => ({
        id: String(row.topId), title: row.title, image: coverUrl(row.frontPicUrl || row.headPicUrl),
        updated: row.updateTime, frequency: row.updateTips,
      })));
    }
    if (!Array.isArray(charts)) throw Error('榜单目录暂不可用');
    charts = charts.filter(chart => chartId(chart.id) && chart.title);
    this.rememberArt(source, charts);
    return {charts, checkedAt: new Date().toISOString()};
  }

  async detail(source, id, page = 1) {
    if (!chartId(id)) throw Error('榜单编号无效');
    page = Math.max(1, Math.min(100, Math.trunc(Number(page) || 1)));
    const offset = (page - 1) * pageSize;
    let result;
    if (source === 'wy') {
      const {playlist, tracks, more, positions} = await this.playlists.neteaseDetail(id, page, fresh);
      result = {chart: {...playlist, updated: dateTime(playlist.updateTime)},
        tracks: tracks.map((track, index) => ({...track, rank: positions[index]})), more};
    } else if (source === 'kg') {
      const reply = await this.music.json(`https://m.kugou.com/rank/info/${id}?json=true&page=${page}`, fresh);
      const {info, songs} = reply;
      if (!info || !Array.isArray(songs?.list)) throw Error('酷狗榜单曲目暂不可用');
      const tracks = songs.list.map((row, index) => ({...catalogTrack(source, row), rank: Number(row.sort) || offset + index + 1}));
      result = {chart: {id, title: info.rankname, image: coverUrl(info.imgurl || info.img_9), description: info.intro,
        updated: songs.list[0]?.rank_id_publish_date || info.rank_id_publish_date, frequency: info.update_frequency,
        count: Number(songs.total)}, tracks, more: page * pageSize < Number(songs.total)};
    } else if (source === 'tx') {
      const {data, songInfoList} = await this.qq('GetDetail', {topid: Number(id), num: pageSize, offset, period: ''});
      if (!data || !Array.isArray(songInfoList)) throw Error('QQ 音乐榜单曲目暂不可用');
      const ranks = new Map((data.song || []).map(row => [String(row.songId), row.rank]));
      const tracks = songInfoList.map((row, index) => ({...catalogTrack(source, row), rank: ranks.get(String(row.id)) ?? offset + index + 1}));
      tracks.sort((a, b) => a.rank - b.rank);
      result = {chart: {id, title: data.title, image: coverUrl(data.frontPicUrl || data.headPicUrl), description: data.intro,
        updated: data.updateTime || data.period, frequency: data.updateTips, count: Number(data.totalNum)},
        tracks, more: page * pageSize < Number(data.totalNum)};
    } else {
      throw Error('此平台的榜单尚未接入');
    }
    this.rememberArt(source, [result.chart]);
    return {...result, tracks: result.tracks.filter(track => track.rid), page, checkedAt: new Date().toISOString()};
  }
}
