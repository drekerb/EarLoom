# 第三方声明（NOTICE）

EarLoom 桌面版本体按 GNU AGPL-3.0-only 发布（见 [LICENSE](LICENSE)）。仓库中包含或移植了下列第三方组件，各自遵循其原始许可证；以下列出作者、固定版本、使用范围与改动说明。

## Folia（AGPL-3.0）

- 来源：<https://github.com/chthollyphile/folia-major>
- 使用方式：代码移植与适配，用于“专注聆听”的歌词渲染、舞台控件与部分面板组件。
- 改动：由 EarLoom 的播放时钟、播放状态与资源生命周期驱动；未包含 Folia 的完整播放器、服务和分析器；Windows 原生窗口与媒体会话由本项目实现。
- 上游声明见 `vendor/folia/NOTICE.md`，逐项文件与行级记录见 [docs/FUNCTION-SOURCES.md](docs/FUNCTION-SOURCES.md)。
- 因为包含 Folia 的 AGPL-3.0 代码，EarLoom 整体按 AGPL-3.0-only 发布。

## LIZI / liziair（MIT）

- 来源：<https://github.com/woshi32s/liziair>，固定提交 `fc81bce0bf42e6e04d934e0398a863529a0bd8cb`。
- 使用方式：唱片漫游（视觉舞台）的文件与资源移植。
- 改动：保留上游 MIT 声明；在本地脚本沙箱中加载，限制预览画布分辨率与刷新率；不带入其在线音源客户端。
- 声明原文见 `public/liziair-stages/NOTICE.md`。

## Mineradio-paused（GPL-3.0-only）

- 来源：<https://github.com/XxHuberrr/Mineradio-paused>
- 使用方式：只借鉴“电影镜头式入场”的视觉方向。启动页的 CSS、素材与实现均为本项目重写，未复制其代码或图片。

## 运行组件与依赖

Electron 44.9.0、Node.js 24.x、Chromium（见 `LICENSES.chromium.html`）、Whisper small 离线模型（MIT，OpenAI 发布）、.NET Framework 4.8 原生辅助程序、PyInstaller `onedir` 下载辅助进程、FFmpeg 运行库与工具、Visual C++ 运行库。各组件遵循其自身许可证，随包许可文本见 `LICENSES/`。

## 许可限制

随包的 `musicdl` 2.14.2 使用 PolyForm Noncommercial 1.0.0，不是 OSI 批准的开源许可证。在取得适用授权或移除/替换该依赖之前，本项目不宣称整个发布包可以不受限制地按 AGPL 再分发，Release 上传默认保持关闭。

## 内容版权

EarLoom 不提供任何音乐内容。界面截图中的歌曲、封面与歌词仅用于展示界面功能，版权归各自权利人所有。
