# Apple Music 本机接入（2026-10-29）

本轮只更新 outputs/MineLink，不更新 ZIP、安装程序或其他平台。

## 当前功能

- 默认中国大陆内容地区，可切换美国、香港、台湾、日本、英国。
- 官方公开页面的歌单、专辑、歌曲搜索；歌单详情按 30 首连续加载，专辑显示公开页面的全部歌曲。
- 大厅使用 Apple Music 官方发现页的精选歌单与歌曲推荐，不冒充个人推荐或完整榜单。
- 公开页面结果有范围限制；搜索只对实际取得的结果分页，不假装已取得整个目录。歌单显示不足时注明，整单下载直接交由 AMDL 解析集合。
- 支持下载单首、勾选歌曲、整份歌单或整张专辑；AAC 原格式，不伪装为无损或 FLAC。
- 下载任务有解析/下载阶段、成功数、失败/部分成功提示与取消。完成文件移至当前下载目录的 Apple Music/批次/作者/专辑，导入现有本地音乐库并读取标签。
- Cookie 凭据仅保存在当前用户 data/apple-music 内；不通过 API、命令行参数或日志返回。授权在独立 Electron session 的 Apple 官方网页完成，不读取普通浏览器资料。
- 下载器子进程按需启动；空闲不启动 Python 服务。退出或取消会终止本项目创建的下载进程树。授权窗口只在用户授权操作时存在。

## 授权与验收

1. 大厅音源选择 Apple Music，按账号所在地区选择内容地区。
2. 点“授权 Apple Music”，在 Apple 官方窗口完成登录。
3. 回播放器点“我已登录，确认授权”。此步只确认本机保存的凭据，实际下载时由上游检查订阅。
4. 先下载一首可用歌曲，检查任务、真实文件、标签、时长和本地播放，再测专辑/歌单。

当前已完成未授权原生界面验收和下载组件失败分支测试。真实账号授权、实际版权歌曲下载及下载后播放尚待用户操作，不能称为完成下载验收。

2026-10-29 后续实测：用户完成 Apple 官方登录，本机确认并保存授权成功。实际提交《七里香》单曲任务后，Apple 账号接口返回 active_subscription=false、storefront=cn；下载器按订阅检查拒绝任务，没有生成音频，正式音乐库维持 665 首。用户随后确认没有订阅，并要求保留现有接入，暂不继续下载验收。故真实账号授权已验证，实际成功下载/导入/播放及整歌单、整专辑下载仍未验收；不能以订阅失败分支替代成功证据。

ALAC 所需 Wrapper/Docker/WSL 未安装或启用。本轮未提供完整 Apple Music 流式播放；后续已取消目录播放按钮的外部跳转，优先读取匹配歌曲 ID 的官方 iTunes 试听；没有试听时在播放器内提示。下载完成后可在本地播放。

## 上游与运行环境

- 来源：https://github.com/Casper-Feehily/AppleMusic-Downloader-enhanced
- 固定提交：96d0a87f2ce5a4edae7e57bc77d144a99c7710f1；版本 2.4.12。
- 未修改上游 amdl 源码；副本在 vendor/applemusic-upstream/amdl，GPL 文件与上游 README 随附。
- 上游 pyproject 引用缺失的 LICENSE-UNLICENSE 导致直接 pip 构建失败；本机采用原源码副本加独立 venv 依赖，安装清单为 vendor/applemusic-upstream/requirements.installed.txt。
- Python 运行环境位于 vendor/applemusic-runtime，只保证当前本机路径使用；不能未经重新打包和干净系统测试就分发该 venv。
- FFmpeg/ffprobe 9.0.2 为已有本机工具的复制，许可证和构建 README 位于上游 bin 目录；本轮未制作发布包。

## 证据

- 诊断数据/apple-native-ui-1029.json：真实 Electron 窗口操作、三类搜索、详情/勾选、未授权拒绝及官方授权窗口。
- 诊断数据/apple-home-1029.png、apple-album-1029.png：隔离 QA 界面截图。
- 诊断数据/apple-worker-negative-1029.json：真实 AMDL 组件在缺失授权时报告失败，未写入成功下载。
- 诊断数据/apple-integration-tests-1029.txt：完整常规回归；6 项原生专项仍按既有规则跳过，不能当作下载验收。
