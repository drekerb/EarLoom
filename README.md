# 音乐播放器 EarLoom 桌面版

> 当前源码版本：**1.1.0**（2026-12-09）。本次更新修复清理记录后的内存残留、设置页空白、歌曲拖动抖动和自定义音源误停用，并删除下载设置中的“播放顺序”控件。完整变更见 [1.1.0 发布说明](docs/RELEASE-v1.1.0.md)。

音乐播放器 EarLoom，不用登录就能在线听：酷狗、网易云、QQ 音乐的歌搜到就放；支持音乐平台下载，也能接入第三方音源脚本，曲库边界由你自己定。桌面歌词逐句滚动、带动态动画，另有唱片漫游和可视化舞台。运行库、Node、Python 全部内置，双击就能用。

> **发布范围：**当前 Release 目标是 Windows 10 22H2 / Windows 11、x64。这个仓库不发布 Android 包；macOS 与 Linux 目前只做源码静态检查，不提供可运行桌面包。
>
> **公开源码范围：**本仓库不包含网易云、酷狗、汽水三个平台下载引擎的实现，只保留 UI、搜索、歌词和通用下载适配层；完整安装包内含编译后的三个引擎。

## 界面截图

| 音乐大厅 | 全部音乐 |
| --- | --- |
| ![音乐大厅：主题配色、发现音乐与榜单精选](docs/images/02-music-hall.png) | ![全部音乐：本地曲库列表与批量操作](docs/images/03-all-tracks.png) |
| **音乐大厅**：主题配色、发现音乐、榜单精选与底部播放条。 | **全部音乐**：曲库列表，支持导入文件夹、选择文件、一键打乱与批量管理。 |

| 歌词舞台 | 唱片漫游（Liziair 舞台移植） |
| --- | --- |
| ![歌词舞台：大字歌词、封面与 LRC 导入](docs/images/01-lyric-stage.png) | ![唱片漫游：视觉舞台选择面板](docs/images/04-liziair-stages.png) |
| **歌词舞台**：大字歌词、封面与 LRC 歌词导入。 | **唱片漫游**：移植 LIZI/liziair 的视觉舞台，可在面板中检索切换。 |

| 专注聆听（Folia 移植） | 大厅详细界面 |
| --- | --- |
| ![专注聆听：Folia 歌词渲染与舞台控件](docs/images/05-folia-focus.png) | ![大厅详细界面：曲库概览与最近加入](docs/images/06-hall-detail.png) |
| **专注聆听**：移植 Folia 的歌词渲染与舞台控件。 | **大厅详细界面**：曲库概览、最近加入与快捷入口。 |

![任务栏与浮动歌词：播放进度、同步歌词与上一首/下一首](docs/images/07-taskbar-lyrics.png)

**状态栏与浮动歌词**：在任务栏上方浮动显示封面、进度与同步歌词，可随时收起。

> 截图为开发机演示曲库，只用于展示界面；仓库不含任何音乐文件。

## 项目见解

### 设计取舍

- 应用外壳使用 Electron，Windows 原生窗口、系统媒体控制和任务栏能力使用 C# 辅助程序。
- Python 仅用于两个隔离的下载辅助进程及构建步骤；它不是主程序入口。桌面包把 Python 辅助进程做成 PyInstaller `onedir`，不要求用户另装 Python。
- Whisper small 模型在用户主动执行歌词/音频校准时本机推理，模型按固定版本下载并在打包时校验 SHA-256。该推理不要求把音频上传给 EarLoom 服务。
- 在线搜索、在线歌词与下载仍要访问对应的第三方平台或解析服务；“本地应用”不代表所有功能都离线。
- 便携包采用完整目录 ZIP，优先保证运行文件齐全、可检查和易备份，不把 EXE 单独压成一个文件。

### 适用场景

- 在 Windows 电脑上整理、播放自己的本地音乐和歌单。
- 在普通播放栏、歌词舞台、专注聆听和唱片漫游之间切换。
- 按需使用本地 Whisper 模型分析本地音频；用在线目录、歌词或下载功能时，需要网络及对应平台的可用权限。

### 与来源项目的差异

- **Folia：**EarLoom 只集成许可允许的特定歌词渲染器、舞台控件和面板组件，并用自己的播放状态、资源清理和 Windows 原生窗口适配；不包含 Folia 的全部播放器、服务和分析器。
- **LIZI：**固定版本的 68 个舞台文件和资源保留 MIT 归属声明；EarLoom 在本地脚本沙箱中运行这些舞台，限制预览画布分辨率与刷新率，不带入其音源客户端。
- **Mineradio-paused：**检查其启动页实现和 GPL-3.0-only 声明后，EarLoom 只借鉴“电影镜头式入场”的视觉方向；启动页 CSS、资源和实现均为本项目重写，没有复制该项目代码或素材。
- EarLoom 的本地曲库、设置、下载流程、Windows 原生桥接和桌面布局沿用本项目自己的数据模型和适配层。

逐项来源、固定版本、许可证和修改范围见[功能来源对照表](docs/FUNCTION-SOURCES.md)及[第三方声明](NOTICE.md)。

### 路线图

1. 解决 `musicdl` 2.14.2 的 PolyForm Noncommercial 许可范围：取得适用授权，或替换该组件后重新审查依赖与发布包。
2. 在干净 Windows 电脑上验证完整 ZIP、WebView2 缺失提示、启动日志和下载辅助进程，再开放 Release。
3. 若要发布 macOS 或 Linux 版本，先为原生窗口、媒体会话、任务栏歌词和构建链提供对应实现，再新增各平台包；当前流水线不会把 Windows 文件冒充跨平台包。
4. 为第三方依赖和模型补充可自动生成的许可证清单及版本更新审查。

## 核心能力

- 播放本地音乐，整理曲库与歌单，读取本地歌词、封面和音频元数据。
- 通过歌词舞台、专注聆听、任务栏歌词、浮动播放控制和唱片漫游展示播放状态。
- 支持导入落雪音乐（LX Music）音源脚本：按落雪音乐的音源协议解析曲目，可与内置在线音源并列使用。
- 移植的 Liziair 舞台与 Folia 专注组件做了内存优化：舞台按需加载、离开即释放，限制预览画布分辨率与刷新率，减少常驻内存占用。
- 提供顺序、随机和单曲循环等播放控制，以及播放队列、上一首/下一首、定位和音量控制。
- 支持本项目接入的在线目录、歌词和下载适配器；在线服务可用性、账号权限、地区和版权以对应平台为准。
- 按需使用本地 Whisper small 模型分析本地音频；模型文件随 Windows ZIP 提供，源码构建时从固定版本拉取并核对哈希。
- 提供 Windows 原生窗口、媒体会话和辅助控制组件。
- 记录本机设置、导入信息和用户数据到程序旁的 `data/`；Release ZIP 不包含开发者曲库、账号数据库、Cookie、下载历史或测试资料。

当前未提供 macOS、Linux 或 Android Release。应用不是面向所有网络音源的通用下载器，也不提供音乐内容本身。

### 下载工具与平台会员

三个平台下载引擎的源码不随公开仓库提供，完整安装包内含编译后的引擎。其余下载工具源码随仓库提供：`desktop/musicdl-worker.py`、`packaging/requirements-musicdl.txt`、`tools/build-python-workers.ps1` 和 `desktop/applemusic-worker.py`。接收方可按 README 的源码构建步骤自行构建，不依赖作者电脑上的账号或运行环境。

如果你自己拥有酷狗、网易云等平台的会员，请先在“平台账号”登录**你自己的账号**，再把下载工具切换为“酷狗引擎”或对应引擎；程序只使用当前账号自身的会员权益。没有会员时仍可选择普通音质，实际可下载音质、版权与地区限制以平台为准。仓库和发布包不含作者的账号、Cookie、API Key、IP 或本地目录。

## 功能来源对照

| 功能 | 来源 | 许可证 | 方式 | EarLoom 的实现范围 |
|---|---|---|---|---|
| 专注聆听歌词舞台、经典文字渲染、背景效果和部分控件 | [Folia](https://github.com/chthollyphile/folia-major) | AGPL-3.0 | 代码移植与适配 | 只集成 NOTICE 中逐项列出的模块；由 EarLoom 播放时钟、状态和资源生命周期驱动。 |
| 68 个唱片漫游视觉舞台 | [LIZI / liziair，固定提交](https://github.com/woshi32s/liziair/tree/fc81bce0bf42e6e04d934e0398a863529a0bd8cb) | MIT | 代码与资源移植 | 保留上游声明；在本地沙箱加载，限制画布像素量和渲染频率；不包含其在线音源客户端。 |
| 电影镜头式启动入场的视觉方向 | [Mineradio-paused](https://github.com/XxHuberrr/Mineradio-paused) | GPL-3.0-only | 灵感参考，随后重写 | 只参考视觉方向；代码、CSS 和图片均未复制。 |
| 本地曲库、用户设置、Windows 原生桥接、隐私审计和 onedir 发布链 | EarLoom | 原创 | 原创 | 由本项目维护，具体依赖仍适用各自许可证。 |

完整行级记录和文件路径见 [docs/FUNCTION-SOURCES.md](docs/FUNCTION-SOURCES.md)。

## 获取与一键下载

### Windows Release

发布后从 [GitHub Releases 最新版本页](https://github.com/drekerb/EarLoom/releases/latest) 获取 `EarLoom-Windows-x64.zip`。直接下载链接：

**[一键下载 EarLoom Windows x64 便携 ZIP](https://github.com/drekerb/EarLoom/releases/latest/download/EarLoom-Windows-x64.zip)**

ZIP 旁附 SHA-256 文件。下载后可在 PowerShell 用 `Get-FileHash .\EarLoom-Windows-x64.zip -Algorithm SHA256` 计算本地哈希，并与 Release 上的 `.sha256` 文件比较。

| 系统 | 当前发布状态 | 说明 |
|---|---|---|
| Windows x64 | 目标平台 | Release 包含完整 onedir 文件夹。需要 .NET Framework 4.8 和 Microsoft Edge WebView2 Runtime。 |
| macOS | 未发布 | 当前源码检查矩阵包含 macOS；桌面原生层和打包目标尚未实现。 |
| Linux | 未发布 | 当前源码检查矩阵包含 Linux；桌面原生层和打包目标尚未实现。 |
| Android | 不在本仓库桌面 Release 范围 | 本次只处理电脑桌面版，不上传 Android 包。 |

## 安装与使用

### 方式一：下载 Release ZIP 后运行

1. 从 Releases 下载 `EarLoom-Windows-x64.zip`。
2. **解压整个 ZIP，并保留解压目录中的所有文件。**
3. 在解压出的 `音乐软件` 文件夹内双击 `EarLoom.exe`。
4. 不要把 EXE 单独拖出来、复制到别处或只保留 EXE。应用依赖同目录的 Electron、Node.js、C# 原生辅助程序、Python onedir 辅助进程、VC++ DLL、模型和资源。
5. 首次启动会在可写的程序目录旁建立 `data/` 保存本机设置和用户资料。移动程序前先正常退出；需要保留本机数据时，将整个 `data/` 一并备份。

完整步骤见 ZIP 内的[使用说明](docs/使用说明.txt)。

### 方式二：从源码构建并运行

EarLoom 使用 Electron、Node.js、C# 和 Python 辅助进程；仓库没有 Python GUI 主程序，也没有 `main.py` 或统一的 `requirements.txt`。因此 `pip install -r requirements.txt` 后执行 `python main.py` 不适用于这份源码。桌面源码构建目标是 Windows x64。

先安装 Git、Node.js 24.19.0、Corepack/pnpm 9.15.9、Python 3.12、PowerShell、Visual Studio Build Tools（含 C#/.NET Framework 编译器）和 .NET Framework 4.8。再执行：

```powershell
git clone https://github.com/drekerb/EarLoom.git
Set-Location REPOSITORY
corepack enable
corepack pnpm@9.15.9 install --frozen-lockfile
python -m pip install -r packaging/requirements-build.txt
.\tools\fetch-whisper-model.ps1
.\tools\build-python-workers.ps1 -PythonExe (Get-Command python).Source
.\tools\prepare-release-runtime.ps1
.\tools\collect-vc-runtime.ps1 -Destination .cache/vc-runtime
.\native\Build.ps1
$electronVersion = (Get-Content desktop/unified.json -Raw | ConvertFrom-Json).version
node tools/build-portable.mjs --electron-dir ".cache/release-runtime/electron-$electronVersion-win32-x64" --vc-runtime-dir .cache/vc-runtime
.\dist\音乐软件\EarLoom.exe
```

构建完成后，便携目录在 `dist/音乐软件/`，压缩包在 `dist/EarLoom-Windows-x64.zip`。Python 音源依赖分别固定在 `packaging/requirements-musicdl.txt` 和 `packaging/requirements-applemusic.txt`，由构建脚本安装进独立环境，再用 PyInstaller 打成 `onedir`。

## 系统要求与外部依赖

> **请先确认这两项 Windows 运行组件已安装：**
>
> - **.NET Framework 4.8 x64**：原生桌面窗口组件需要它。
> - **Microsoft Edge WebView2 Runtime**：Windows 原生 WebView 需要它。Windows 11 通常已带；部分 Windows 10 电脑需要单独安装 Evergreen Runtime。

| 组件 | Release ZIP | 源码构建 / 运行 |
|---|---|---|
| Electron 44.9.0、Node.js 24.19.0 | 随包提供 | 构建脚本下载官方压缩包并核对 SHA-256。 |
| Python 下载辅助进程 | PyInstaller `onedir` 随包提供 | 需要 Python 3.12 和 pip；构建环境由脚本放在 `.cache/`。 |
| Whisper small 离线模型 | 随包提供 | 从固定模型修订版下载，逐文件校验 SHA-256。 |
| FFmpeg | Electron 附带 FFmpeg DLL；Apple Music 辅助源目录带所需 FFmpeg 工具 | 源码运行或构建需保留项目内的授权文件和 FFmpeg 运行文件。 |
| Visual C++ 运行时 | x64 app-local DLL 随包提供 | Windows 原生构建机需要 Visual Studio Build Tools；发布包构建会从官方 Build Tools redistributable 目录复制运行 DLL。 |
| .NET Framework 4.8、WebView2 Runtime | **系统外部依赖** | Windows 原生运行/构建需要。WebView2 Runtime 必须存在于使用者电脑。 |

不要从不明网站下载替换 DLL。Electron、Node 和模型下载在构建时均做固定版本或哈希核验。

## 构建流程与目录

```text
dist/
├── 音乐软件/
│   ├── EarLoom.exe
│   ├── 使用说明.txt
│   ├── SHA256SUMS.txt
│   ├── resources/            # Electron app 与本地界面
│   ├── runtime/              # Node.js 与本地运行资源
│   ├── vendor/               # onedir 下载辅助进程及许可证保留的源资源
│   ├── models/whisper-small/  # 固定版本的离线模型
│   ├── native/               # Windows 原生 host 程序
│   └── data/                 # 首次运行才生成，不进入发布 ZIP
└── EarLoom-Windows-x64.zip
```

压缩包本身顶层包含 `音乐软件/`，不能把文件夹内容抽平。构建程序会扫描发布暂存目录，拒绝用户数据、Python 字节码、虚拟环境配置、日志和本机数据库文件，并在 ZIP 中确认 `EarLoom.exe` 与 `使用说明.txt` 存在。

## FAQ

### 为什么 ZIP 有很多文件？

这是 `onedir` 便携包。Electron、Node、Python 辅助进程、VC++ 运行 DLL、Whisper 模型和资源需要并列放在完整文件夹里运行。

### 下载后能离线用吗？

本地曲库播放和已打包的本地 AI 模型可以离线工作。在线搜索、歌词、在线音源解析和下载需要网络，并受第三方服务、账号地区、订阅和版权限制。

### AI 会把我的音频上传吗？

内置 Whisper small 推理针对本地音频在本机执行。使用在线目录、在线歌词或在线下载时，相关请求会发送给对应第三方服务；可选本机 Ollama 主题服务也由用户自行配置。不要把它描述成“所有功能完全离线”。

### 为什么 macOS、Linux 和 Android 没有 Release？

当前桌面原生 host、WebView2 集成和自动构建只面向 Windows x64。Android 不属于这个桌面仓库；macOS/Linux 需要先实现并验证对应的桌面原生层。

### 为什么不能按常见 Python 项目运行？

Electron/Node 是桌面入口；Python 只是辅助进程。仓库没有 `main.py`，也没有统一的 `requirements.txt`。请按“从源码构建并运行”执行。

### 发布许可是否已经全部确认？

没有。`musicdl` 2.14.2 的 PyPI 元数据标明 PolyForm Noncommercial 1.0.0。获得适用授权或替换该组件前，不能把这个组合包宣传成不受限制的开源发行版；Release 工作流默认阻止上传 GitHub Release。

## 故障排查

1. 确认已完整解压整个 ZIP，没有单独移动 `EarLoom.exe`。
2. 确认 .NET Framework 4.8 和 Microsoft Edge WebView2 Runtime 已安装。
3. 确认杀毒软件没有隔离 `native/` 或 `vendor/` 下的随包文件；从可信 Release 下载并校验 SHA-256。
4. **用 CMD 把 exe 拖进去回车，看报错。**
5. 查看 EXE 同级 `error_log.txt`。程序会尽量脱敏本地路径、邮箱、IP 和凭证字段，但请在把日志发到 Issue 前再次检查。
6. 若问题只发生在某个在线平台，注明平台、操作时间、错误阶段和应用版本，不要粘贴 Cookie、授权文件、完整签名 URL 或个人数据库。

## 隐私与安全声明

- `data/`、本地曲库、账号授权、浏览器资料、搜索历史、播放设置和下载记录只用于本机功能，不进入 Git 或 Release ZIP。
- 默认本地服务只绑定回环地址。用户主动开启局域网共享时，才会监听局域网接口；使用前请确认本机网络环境和共享设置。
- 未在本次源码静态检查中发现应用分析或崩溃日志上传 SDK。在线音乐、歌词和下载适配器会与其上游服务通信，平台可能按自身政策处理请求。
- Whisper 模型本机推理；在线服务所需的搜索词、歌曲标识或授权请求不会因为本地推理而自动变成离线。
- 程序不附带任何用户音乐、账号 Cookie、API Token、个人数据库、私有 IP 或个人截图。
- 错误日志保存在 EXE 同级，最多保留约 512 KiB，并做常见本地路径、邮箱、IP 和凭证字段脱敏。提交日志前仍由用户检查。
- 在线音乐、歌词和图片的使用须遵守对应平台条款与版权许可。EarLoom 不提供音乐内容本身，也不为绕过平台访问控制作保证。

详细本地数据范围见[使用说明](docs/使用说明.txt)与本页“隐私与安全声明”一节。

## 许可证

EarLoom 与包含的 Folia 改编代码按 GNU AGPL-3.0-only 发布，完整文本见 [LICENSE](LICENSE)。LIZI 舞台文件按各自 MIT 声明保留来源和许可证；Electron、Node、模型、Apple Music 辅助源及其他依赖遵循各自许可证，见 [NOTICE.md](NOTICE.md) 和 `LICENSES/`。

**发布限制：**当前随包 `musicdl` 2.14.2 使用 PolyForm Noncommercial 1.0.0。此许可不是 OSI 批准的开源许可证，且其非商业范围需要单独核实；在取得适用授权或移除/替换该依赖前，不能宣称整个下载包可不受限制地按 AGPL 再分发。Actions Release 上传默认需要仓库变量 `MUSICDL_LICENSE_APPROVED=true`。设置该变量代表发布维护者已经完成独立许可审查，不会自动赋予第三方许可。

在线音乐相关能力也受各音源平台用户协议、账号授权、地区可用性和版权限制。用户应只处理有权访问和使用的内容。

## 贡献指南

1. 先阅读 [NOTICE.md](NOTICE.md)、[功能来源表](docs/FUNCTION-SOURCES.md) 和相关许可证，不能把上游代码改名后标为原创。
2. 通过 Issue 说明问题、Windows 版本、EarLoom 版本、复现步骤和预期结果；不要上传账号资料、私人曲库、未脱敏截图或日志。
3. Pull Request 说明行为变化、触及的原生/下载/本地数据路径、打包影响和手工核验结果。
4. 新依赖必须固定版本、注明许可证、来源和用途，并说明是否会联网或读取用户数据。
5. 发布前运行工作流中的源码语法检查和隐私扫描。不要提交 `data/`、`work/`、截图、日志、`.pyc`、构建目录、下载模型权重或本机虚拟环境。
6. 贡献代码默认按 AGPL-3.0-only 提交；包含第三方代码时，需在提交前说明来源、准确提交版本、许可证和改动范围。

## 发布前状态

当前目标是 Windows x64 onedir ZIP。`musicdl` 许可审查完成前，自动 Release 上传保持关闭。逐项第三方来源与许可证见[功能来源对照表](docs/FUNCTION-SOURCES.md)与[第三方声明](NOTICE.md)。
