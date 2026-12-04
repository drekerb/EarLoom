# GitHub 仓库元数据

## About 简介

> Windows x64 本地音乐播放器，提供歌词舞台、唱片漫游与可选的本地 Whisper 音频分析。

仓库地址：<https://github.com/drekerb/EarLoom>（PUBLIC，默认分支 `main`）。README 中的下载与克隆链接已经指向该 slug；改名后 GitHub 会对旧地址做 301 跳转。请不要把开发者本机用户名、私人邮箱、电脑名、私有 IP 或本地目录放入 About、Topic、Release 标题或说明。

## Topics 建议

```text
music-player
windows
electron
local-music
lyrics
whisper
offline-ai
pyinstaller
onedir
agpl
lx-music
folia
```

不要添加 `android`、`macos` 或 `linux` 作为已支持平台 Topic；当前没有这些平台的桌面 Release。

## Release 工作流

- 推送 `v*` tag，或手动运行 `Validate and publish desktop release` 并指定已存在的 tag。
- 工作流在 Windows、macOS、Linux 上运行源码语法与隐私检查；只在 Windows x64 构建完整便携 ZIP。
- 每次构建先上传 Actions artifact：`EarLoom-Windows-x64.zip` 与 `.sha256`。
- `publish-release` 只在仓库 Actions variable `MUSICDL_LICENSE_APPROVED` 等于 `true` 时执行。当前许可审查尚未完成；默认不设置此变量。设置前必须确认 musicdl 组件的许可和再分发范围，且取得需要的授权或先替换依赖。
- 仓库已绑定 `drekerb/EarLoom`，Release 下载链接可以对外公布；实际 Release 仍受下一条许可条件约束。

## 发布说明模板

发布说明直接在 GitHub Release 页面填写，至少包含：tag、本次变更、验证环境（Windows 版本与架构）、已知限制、ZIP 的 SHA-256，以及第三方许可证变动。Release 标题不包含个人账户信息。
