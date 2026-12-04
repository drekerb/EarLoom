# 导入音源配置

入口：设置 → 下载与缓存 →「导入文件」或「粘贴地址」。可多选文件；检测实际音频后，可用项加入下载工具，选择自动保存。

LX JS 使用已有歌曲平台搜索，然后选择该音源下载。MusicFree JS 同时加入在线音乐来源列表，可搜索其自己的歌曲，下载工具选择同名音源。下载记录保存音源名称，沿用现有文件删除流程。

可导入：LX/MusicFree JS、MusicFree JSON订阅、TXT脚本地址清单、MineLink JSON/XML接口配置。不同软件相同扩展名不代表协议一致；不兼容格式、PY程序、纯歌词插件会显示明确原因，不执行Python。每个文件2MB，多选上限10，订阅每次20，当前账号上限100。

状态包括可用、音源无效、暂时无法连接、需要授权、限流、格式或功能不支持。失败项保留识别结果，可以重新检测或移除。一次样例验证成功不保证全曲库可用。

脚本在独立Edge临时环境执行，不在服务端eval；无本机文件、Node或命令行接口，网络经公网地址与DNS检查，拒绝私网及本机访问。不开启正式用户Cookie，未绕过密钥、VIP、TLS或限流。需要Microsoft Edge。临时测试音频及浏览器目录自动清理。

实现：lib/custom-sources.mjs、custom-source-browser.mjs、custom-source-http.cjs；vendor/custom-source-runtime包含已验证依赖浏览器包、版本锁和许可证。前端custom-sources-ui.mjs/css，下载流程复用OnlineMusic与DownloadHistory。

实际验收：隔离4498无调试端口原生应用启动；K×H 1.7.17真实导入并下载240秒M4A；Audiomack真实导入、搜索、下载226.48秒M4A。两份下载均通过实际音轨/时长校验，随后通过下载记录删除实体文件。UI实际文件选择导入自建可用/失效测试脚本，分别显示可用/音源无效，失效选项禁用，重新检测有效；重启保留已导入源和已选工具。230项测试224通过6既有跳过，0失败。

验证中修正MusicFree音质参数standard映射，新增回归覆盖。一次带调试端口测试启动被自动审批拒绝，未重试该操作；改为无调试端口应用启动及受支持浏览器测试。

证据：诊断数据/custom-source-api-1030.json、custom-source-musicfree-1030.json、custom-source-import-ui-1030.jpg、custom-sources-tests-1030.txt。正式恢复及数据核对见任务续接与验收清单最终条目。

## MineLink JSON接口格式

```json
{"format":"minelink-source-v1","name":"我的音源","platforms":["kg","wy"],"resolve":{"url":"https://你的服务/resolve?source={source}&id={id}&quality={quality}","result":{"url":"data.url","format":"data.format"}}}
```

支持GET或POST、headers、body及返回字段路径；URL/参数占位符为id/rid/source/title/artist/quality。可选testTrack提供真实测试歌曲的source、rid、title、artist、duration，否则用已知对应平台样例。

XML对应minelink-source根节点，name、platforms（逗号分隔）、url、url-path标签；不支持外部实体。
