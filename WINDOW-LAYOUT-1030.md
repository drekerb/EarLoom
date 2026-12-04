# 滚动条与窗口边缘遮挡修复（2026-10-30）

用户报告多个页面内容与窗口按钮重叠，窗口边缘滚动条被缩放光标接管，左键无法拖动。已在真实Windows窗口复现，并统一修正布局。

## 复现证据

- 主列表滚动条位于窗口右边缘，5px宽；WM_NCHITTEST返回11（HTRIGHT，调整右边界大小），真实鼠标左键拖动130CSS像素后scrollTop仍0。主滚动容器top42、高970、bottom1012，超出970视口并被底部播放器覆盖。
- 专注模式设置面板top24，而窗口关闭按钮纵向9–39；在面板滚动条顶部命中的是data-window-action=close按钮，说明不是视觉错觉。
- 基线见诊断数据/scroll-before-1030.json、focus-overlap-before-1030.json。

## 修正

新增公共window-layout.css：窗口模式统一48px标题栏保留区、14px边缘保留区；主滚动容器止于底部播放器上方，滚动条12px可操作宽度。专注设置面板、返回按钮、时间轴、普通播放头栏、歌词舞台共同避开窗口按钮。全屏标题保留区为0，正常利用屏幕。保留原生窗口拖动、调整大小、全屏及圆角行为，不修改原生边框点击逻辑。

## 实际Windows验收

使用P/Invoke读取真实WM_NCHITTEST并通过SetCursorPos/mouse_event发出真实鼠标左键拖动，未以设置scrollTop或滚轮代替拖动。

- 修复后主滚动条命中1（HTCLIENT），130CSS像素拖动使scrollTop变212.67。
- 大窗口主列表、设置、专注面板，小窗口主列表/专注面板、全屏主列表，共6次真实拖动均成功，偏移分别180、307.33、174.67、275.33、271.33、153.33。
- 小窗口1000×680下专注面板top60，窗口按钮bottom39，无交叠，设置面板滚动命中自身区域。
- 首页、全部音乐、喜欢、设备、下载记录、设置，及11个设置标签的公共容器边界均在标题栏下、播放器上；歌词舞台头栏top62，播放队列实际拖动223.33。
- 窗口最外沿仍命中HTRIGHT=11，可正常缩放；全屏/退出全屏验证通过。
- 224项检查218通过、6既有跳过、0失败。没有新增低价值静态布局断言，以真实原生输入和边界测量作为本次主要验收。

证据：诊断数据/scroll-after-1030.json、window-layout-native-1030.json、queue-lyrics-layout-1030.json、focus-layout-after-1030.png、lyrics-layout-after-1030.png、window-layout-tests-1030.txt。辅助脚本仅供本机QA；第一次使用系统Windows PowerShell执行本地脚本被其执行策略拒绝，未更改策略，改用本会话已有RemoteSigned策略的PowerShell运行时执行本地自有脚本成功。

全部验收只在隔离QA4498中进行。正式音乐、歌单、账号、下载设置和播放模式不改，不制作ZIP。

补充：浅色主题实际OS拖动212.67通过，边缘留白与主区域均rgb(246,248,251)，未出现黑色边条。证据scroll-light-after-1030.json与library-light-after-1030.png。
