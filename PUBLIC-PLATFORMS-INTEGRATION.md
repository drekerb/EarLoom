# Spotify、汽水与 YouTube Music 接入记录（2026-10-29）

最新状态：用户随后要求移除 Spotify、YouTube Music，两个入口及相关历史收藏的界面展示已过滤，数据未删除。汽水已新增真正的歌曲/歌单/专辑搜索、专辑详情，以及官方分享视频的音频播放。视频/小说全站搜索与推荐仍未接通。以下早期记录按历史范围阅读，最新验收见 GAME-CRASH-AND-QISHUI-1029.md。

## 已接入的范围

- Spotify：读取两个实际验证成功的官方公开嵌入歌单（Top 50 - USA、Today's Top Hits），大厅显示歌单及从榜单取得的 12 首歌曲，歌单可在应用内打开查看公开曲目，曲目按 30 首加载。嵌入页可能不提供完整歌单，不代表全库、个人推荐或完整榜单服务。
- 汽水：读取发现页公开推荐歌单，返回当前批次 10–12 个歌单及 12 首推荐歌曲；歌单详情按上游 cursor 继续加载，按歌曲 ID 去重，保留真实名称、作者、专辑与时长。推荐内容不是热度排名，也不是个人账号推荐。
- 歌单封面与详情/收藏已接入现有本地服务。汽水图片必须按官方公开分享页使用 template_prefix + crop-center 参数，不能直接请求未处理的原图地址。
- 没有提供的歌曲封面用占位，不拿歌单封面冒充歌曲封面。不显示不存在的播放次数。

## 尚未接入的范围

- Spotify、汽水的全库歌曲/歌单/专辑搜索、会员整曲播放和下载。搜索页显示真实缺口，不用当前精选过滤结果冒充全库搜索。
- YouTube Music：当前网络访问官方首页返回所在地区不可用，尚未接入歌曲、歌单与搜索。用户确认其浏览器也不能正常打开 Spotify/YouTube，汽水可正常访问。未更改网络、代理或地区，没有使用其他平台内容填充。
- 后续按用户要求取消自动打开外部窗口：汽水官方分享页未加密的公开音频、Spotify 官方试听直接交给播放器播放。没有可用音频时在软件内提示；不解密保护音频、不把试听冒充整曲。

## 实现与证据

- 新增 lib/public-music-catalogs.mjs，并复用已有 online-music、online-playlists、HTTP 封面/收藏/详情和大厅组件。两分钟、最多 12 项缓存，合并同键并发请求，无新增常驻进程。
- 汽水接口路径和字段参考 https://github.com/guowenye/qishui-api ，固定提交 e409c10fe7441a10d370da7da61d62bbc1e5126c；未运行其服务或接入下载/解密能力。MIT 文本保存于 vendor/qishui-catalog-reference-LICENSE.txt。
- Spotify 数据来自 https://open.spotify.com/embed/playlist/37i9dQZEVXbLRQDuF5jeBp 和 https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M 。内容更新由平台决定，不硬编码歌曲或排名。
- 原生隔离数据：mineradio/work/online-qa/public-platforms-1029，端口 4493。实际点击 Spotify/汽水歌单详情、封面加载、下载按钮禁用、YouTube 限制提示通过，无 Runtime.exceptionThrown。
- 最后原生证据：诊断数据/public-platforms-native-1029.json；Spotify 2 歌单/12 曲/2 封面，汽水 12 歌单/12 曲/12 封面，歌单详情可打开。
- 全量常规测试：191 项、185 通过、6 原生专项跳过、0 失败。此次真实窗口专项单独记录，跳过项不视为通过。
- 未更改用户音乐、账号、热键、Apple 授权及分享 ZIP/安装包。

## 取消跳转与音源精简（后续更新）

- 酷我（kw）和哔哩哔哩（bili）从配置和音源菜单移除；原有本地音乐、收藏与账号资料保留，不删除下载文件。旧配置也不能重新显示这两个入口。
- 新增 lib/public-audio.mjs，JSON 平衡提取，不执行网页脚本；校验歌曲 ID、媒体域名和未加密标志；只交接平台公开音频。
- 真实原生鼠标点击：截图中汽水 LOVE SCENARIO 实际播放 44.907 秒试听；Spotify Housewife 实际播放 28.868 秒试听；两者 opened=true、paused=false、进度超过 1 秒。公开音频播放没有写入本地音乐库。
- /online/open-official 请求为 0，只有主界面与原有 audio 页面，未弹出网页；无新 Runtime.exceptionThrown。证据：诊断数据/native-public-audio-ui-1029.json/png。
- 全量回归更新为 196 项、190 通过、6 原生专项跳过、0 失败。完整歌曲与下载仍受各平台提供的资源和授权限制。
