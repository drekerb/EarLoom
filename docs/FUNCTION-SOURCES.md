# 功能来源对照表

本表按实际纳入的模块拆分；“未复制代码”表示只研究功能或视觉方向，不取得、改名或重新声明上游实现。所有保留的上游文件仍带其原始版权/许可证。

| 功能名称 | 原项目 | 原链接 | 原许可证 | 移植方式 | 改动说明 |
|---|---|---|---|---|---|
| 专注聆听的经典逐字歌词渲染器与 latent 背景效果 | Folia | [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)，本地记录版本 `a8199f85c0e812e76b7f51d5b0d64dfce6eca242` | AGPL-3.0；上游仓库说明其采用 AGPL-3.0 | 代码移植 | 保留上游模块和 LICENSE；由 MineLink 的 `entry.tsx`、`estimatedWords.ts`、`stores/motionSignals.ts` 与 `services/beatFx/beatFxLive.ts` 接入播放时钟、主题与资源生命周期。只集成经典渲染和 latent 背景，不包含 Folia 全部视觉器或服务。 |
| 专注聆听中的 Hanabi、Machi、Nebbia 舞台 | Folia | [folia-major](https://github.com/chthollyphile/folia-major)，本地记录版本 `4a545c96229664c0e07d4fb04971264e8d75fdd2`（Nebbia 笔画数据另保留来源许可证） | AGPL-3.0；Nebbia 字形笔画数据按其随附许可证 | 代码与资源移植 | 舞台由 MineLink 既有专注窗口按需挂载；不移植 Folia 独立摄像头播放条、HTDemucs 离线分析或全部在线服务。字形笔画和 MIT 精灵图各自保留原始许可证及修改说明。 |
| 专注聆听播放控件、进度条、时间线、设置页签和控制面板 | Folia | [folia-major](https://github.com/chthollyphile/folia-major)，本地记录版本含 `upstream-src/components/panelTab` | AGPL-3.0 | 代码移植与适配 | 上游控件接入 MineLink 自己的队列、播放、音量、主题和窗口状态；补充本地可访问名称、焦点处理和 host 可见性回报。Folia 模组槽在 MineLink 中没有内容。 |
| 唱片漫游视觉舞台，共 68 个文件 | LIZI / liziair | [固定提交 `fc81bce0bf42e6e04d934e0398a863529a0bd8cb`](https://github.com/woshi32s/liziair/tree/fc81bce0bf42e6e04d934e0398a863529a0bd8cb)，`public/stages` | MIT（该固定提交的 `package.json` 声明 MIT） | 代码与资源移植 | 保留 68 个上游舞台和各自图片、字体、glyph 及第三方声明；MineLink 在本地受限脚本环境加载、限制预览画布分辨率和刷新率。不包含上游在线音源 client。缺失的 `663-spring-verse.html` 不伪造补入。 |
| LIZI 内使用的 GSAP 资源 | LIZI / liziair | 同上固定提交；随附于 `public/liziair-stages/assets/508-gsap.min.js` | 上游 NOTICE 指向 GSAP Standard License；须按对应版本条款使用 | 原样保留第三方依赖 | 保留原文件注记和 `public/liziair-stages/NOTICE.md`。该资源不因外层舞台 MIT 声明而自动改用 MIT。 |
| 启动时电影镜头式入场方向 | Mineradio-paused | [XxHuberrr/Mineradio-paused](https://github.com/XxHuberrr/Mineradio-paused)，本地检查记录 `d43de565acabfdc1a9c9820a27e81a98ccbebcef` | GPL-3.0-only（上游 `package.json`） | 灵感参考后重写 | 对照过其 splash 模块、CSS 和许可证；未复制上游实现或素材。MineLink 的字标、CSS、遮罩和封面构图独立实现，见本地 `ENTRANCE-REVISION.md`。 |
| 本地曲库、播放器状态、Windows 原生 host、启动流程、隐私审计和 onedir 发布脚本 | MineLink | 本仓库 | AGPL-3.0-only；第三方依赖保持各自许可证 | 原创 | 这些由 MineLink 维护，不把许可证不同的依赖、字体、图片或模型改称原创。 |
| musicdl 音源解析辅助适配层 | musicdl 2.14.2 | [PyPI 固定版](https://pypi.org/project/musicdl/2.14.2/)；本仓库包装器在 `desktop/musicdl-worker.py` | PolyForm Noncommercial 1.0.0（仅限该依赖） | 功能重写/调用依赖 | MineLink 写了独立 JSON stdin/stdout 包装器并限制结果必须匹配选中歌曲 ID；未把上游包代码声明为原创。该非商业许可的组合分发范围尚需单独确认，Release workflow 默认阻止上传。 |
| Apple Music 下载适配器 | AppleMusic-Downloader-enhanced / AMDL | [上游仓库](https://github.com/Casper-Feehily/AppleMusic-Downloader-enhanced)，本地 `vendor/applemusic-upstream` 记录版本为 2.4.12 | GPL-3.0-or-later（本地上游 LICENSE/README） | 代码移植与适配 | 保留上游目录及 LICENSE；`desktop/apple-download-worker.py` 通过本机 stdin 接收凭据，不把凭据放入命令行参数或错误日志；错误回传只发固定提示。 |
| Whisper small 离线模型 | Xenova / whisper-small | [固定模型仓库](https://huggingface.co/Xenova/whisper-small/tree/2d67713f236afa48a18992566e7647f6ca848e13) | Apache-2.0（模型仓库许可证） | 预训练模型资源 | 不把模型权重改称原创。仓库只跟踪固定版本 `MODEL.json`；Windows CI 下载固定 revision 并逐文件校验 SHA-256，Release ZIP 再将模型文件作为资源目录收集。 |

## 许可证发布说明

- `LICENSE` 是 MineLink 核心及其 Folia 改编部分的 AGPL-3.0-only 全文；Electron 的旧 MIT 文件移至 `LICENSES/Electron-MIT.txt`。
- MIT、Apache、GPL、AGPL 与其他依赖的完整许可证/声明按各自原目录和 `LICENSES/` 保留。
- `musicdl` 2.14.2 在 PyPI 声明 PolyForm Noncommercial 1.0.0。该依赖的许可范围和它与整个组合包的发布方式尚未完成独立审核；不将它描述成 OSI 开源许可证，也不自动假定可以在所有场景中再分发。
- 对未能在本地源文件或固定上游 revision 中核实的组件，必须在本表标为“需人工确认许可证/功能”，不能凭印象填写。本表只对已找到版本证据的条目作上述记录。
