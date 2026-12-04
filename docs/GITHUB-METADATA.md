# GitHub 仓库元数据

## About 简介

> Windows x64 本地音乐播放器，提供歌词舞台、唱片漫游与可选的本地 Whisper 音频分析。

仓库还未创建 Git remote，因此 Release 链接中的 `OWNER/REPOSITORY` 需要在仓库建好后替换为真实 slug。请不要把开发者本机用户名、私人邮箱、电脑名、私有 IP 或本地目录放入 About、Topic、Release 标题或说明。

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
```

不要添加 `android`、`macos` 或 `linux` 作为已支持平台 Topic；当前没有这些平台的桌面 Release。

## Release 工作流

- 推送 `v*` tag，或手动运行 `Validate and publish desktop release` 并指定已存在的 tag。
- 工作流在 Windows、macOS、Linux 上运行源码语法与隐私检查；只在 Windows x64 构建完整便携 ZIP。
- 每次构建先上传 Actions artifact：`MineLink-Windows-x64.zip` 与 `.sha256`。
- `publish-release` 只在仓库 Actions variable `MUSICDL_LICENSE_APPROVED` 等于 `true` 时执行。当前许可审查尚未完成；默认不设置此变量。设置前必须确认 musicdl 组件的许可和再分发范围，且取得需要的授权或先替换依赖。
- GitHub owner/repository 尚未绑定，配置真实仓库链接后再公布 README 下载按钮。

## 发布说明模板

请复制 [RELEASE-NOTES-TEMPLATE.md](RELEASE-NOTES-TEMPLATE.md)，填入本次 tag 的具体内容，并删除所有未完成的提示行。Release 标题不包含个人账户信息。
