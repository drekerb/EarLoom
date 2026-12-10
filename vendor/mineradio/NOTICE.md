# Mineradio 汽水音乐接入（GPL-3.0）

- 来源：<https://github.com/XxHuberrr/Mineradio-paused>
- 使用方式：代码移植，用于 Earloom 的汽水音乐账号登录（官方扫码）、个人歌单与歌曲读取、按账号权益播放。
- 上游许可证：GPL-3.0（Mineradio 仓库 LICENSE）。
- 包含文件：`qishui-api.js`、`qishui-auth-v6.js`、`qishui-qr-login.js`、`qishui-auth-v6/`、`qishui-audio-decryptor/`、`kugou-api.js`。
- 改动说明：
  - Earloom 通过 `desktop/qishui-account.cjs` 适配器调用，不直接改动上游文件；
  - 登录会话文件路径从上游目录改为 Earloom 的 `data/qishui-login.json`（`data/` 已被 .gitignore 忽略，不上传）；
  - `qrcode` 依赖改为延迟加载，未安装时不拖垮应用启动，仅扫码功能不可用；
  - `kugou-api.js` 通过 `desktop/kugou-discovery.cjs` 适配器调用，读取账号歌单/歌曲/搜索/播放（酷狗 KuGoo cookie 来自 Electron session）；
  - QQ 音乐的个人歌单与喜欢歌曲读取参考 Mineradio 的 `server.js` 中 QQ 接口（`fcg_user_created_diss`、`fcg_get_profile_order_asset`、`CgiGetDiss`），在 `desktop/qq-discovery.cjs` 中实现。
- 许可证兼容：GPL-3.0 与 AGPL-3.0 兼容（AGPL-3.0 第 13 条），并入后 Earloom 整体仍按 AGPL-3.0-only 发布（见根目录 LICENSE 与 NOTICE.md）。
