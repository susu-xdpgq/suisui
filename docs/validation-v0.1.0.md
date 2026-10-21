# v0.1.0 本地预览版验证

日期：2026-10-22。环境：macOS 26.5.2、Apple Silicon、Node 22.22.3、Electron 45.0.0。范围是本地试用与验证，不是公开发行。

## 已通过

| 项目 | 证据与范围 |
| --- | --- |
| 类型与构建 | `npm run typecheck`、`npm run build` 通过 |
| 逻辑测试 | `npm test`，5 个文件、55 项通过；包含农历权威对照、闰月/大小月、2 月 29 日、时区、ICS、输入校验、存储和调度 |
| Mac 实际窗口 | 开发运行与最终 ad-hoc 签名 arm64 包均通过 `npm run test:desktop` |
| 资料与重启 | 实际 UI 录入农历生日、修改备注、添加第二个纪念日、自定义提前 0 天、指定提醒方式与时间；通过 preload/IPC 保存后退出重启，资料保留 |
| 备份恢复 | 实际 IPC 导出 JSON、无效导入不影响现有资料、有效导入保留恢复前备份；文件选择与确认仅在隔离测试里替换 |
| 日历导出 | 实际 IPC 写出 10 年具体日程、包含 VALARM、不含私密备注、记录导出范围；未访问用户日历 |
| 窗口生命周期 | 关闭窗口后仍有后台进程，可重新显示；测试结束正常退出 |
| 安全边界 | renderer 无 `require`；sandbox/contextIsolation、限定主框架 IPC、禁止新窗口与外部导航；无界面运行错误 |
| Mac 签名 | `codesign --verify --deep --strict` 通过，采用 ad-hoc 本地签名 |
| Mac 通知请求 | 最终包 Native Notification 返回 `show`，表示系统接受请求；未将其等同于目视确认通知横幅 |
| 文案 | 空状态为「那些值得记住的日子」，24 px，无强制两行；已检查实际截图 |

最终 Mac arm64 集成结果：`scratch/desktop-tests/run-eZfREV/results.json`；配套 `empty.png`、`preview.png`、`editor.png`。Mac 原生通知证据：`scratch/signed-notification-4qzQ2x/result.json`。临时资料不提交、不擅自删除。

## 本地产物

目录：`app/release/`。

- `ImportantDays-0.1.0-mac-arm64.dmg`：适用于 Apple Silicon；打包内应用已在本机运行验证。
- `ImportantDays-0.1.0-mac-x64.dmg`：适用于 Intel Mac；构建完成，未在 Intel Mac 实机运行。
- `ImportantDays-0.1.0-windows-x64-setup.exe`：Windows x64 安装包；交叉构建完成，未在 Windows 实机安装运行。

两个 DMG 使用本地 ad-hoc 签名，没有 Developer ID 公证；Windows 未正式签名。Windows 当前保留 `signAndEditExecutable:false` 的跨平台构建设置，应用 EXE 的品牌图标/资源编辑留待目标环境验证。不能把这些产物描述成已满足公开分发要求。

两个 DMG 的 `hdiutil verify` 均通过。SHA-256：

```text
1eec0f1303953d85fd45f8aaf31fc8e637d3293a450bdddbac914acb3393eb24  ImportantDays-0.1.0-mac-arm64.dmg
a8925cf16e7cc2e46f646fa6497f1dc0e789567c4073317a697d429e15405df0  ImportantDays-0.1.0-mac-x64.dmg
1832fa16068dfb1cc1b1772d5690a072db38aa1c14b07c47441c16f2c82b6c74  ImportantDays-0.1.0-windows-x64-setup.exe
```

## 已解决的问题

- 导入前备份曾可能落后于并发保存：备份与替换放入同一写队列，并有回归测试。
- 曾可保存超过启动读取上限的资料：统一 20 MB 读写限制，拒绝过大数据时保留现有资料并能继续保存。
- 后台通知错误曾只在首次加载时读取：现会在聚焦、打开设置、通知测试后与可见窗口每 30 秒刷新 AppInfo，不覆盖编辑草稿。
- Mac 原测试包 `identity:null` 导致签名校验失败，通知返回 `UNErrorDomain 1`；改用 `identity:"-"`、`hardenedRuntime:false` 后，签名校验通过且系统接受原生通知请求。本地签名不使用开发者证书或私钥。

Electron v45 要求 macOS 通知应用具有有效签名；它会自动请求通知权限，而 `isSupported()` 不代表已获授权。`show` 是请求被系统接受的信号。参考：[通知文档](https://github.com/electron/electron/blob/v45.0.0/docs/api/notification.md)、[授权源码](https://github.com/electron/electron/blob/v45.0.0/shell/browser/notifications/mac/notification_presenter_mac.mm)、[show 事件源码](https://github.com/electron/electron/blob/v45.0.0/shell/browser/notifications/mac/cocoa_notification.mm)。

## 尚未验收与使用边界

- Windows、Intel Mac 的安装、通知、休眠恢复、通知权限拒绝等实际系统行为未完成；当前没有已确认可用的 Windows 实机环境。
- Apple 日历和 Outlook 的实际导入、提醒保留、重复导入及修改行为未完成，不能宣称客户端全面兼容。没有对真实日历执行写入或删除。
- 系统通知要求应用后台运行；完全退出、重启后未打开应用、关机或休眠期间不承诺准时通知。不补发积压历史通知。
- `.ics` 为一次性快照，用户仍需打开并确认导入；修改应用内资料不会更新外部日程。农历导出最多未来 10 年，提醒时区固定为导出电脑时区。
- 构建有一个约 568 kB 的前端 bundle 体积提示，未隐藏该提示。当前离线桌面预览可正常运行，后续可按实测启动性能再优化。
- 没有公开发布、git push、CI/CD、密钥配置、全局依赖安装或系统设置修改。

## 复验

在 `app/` 执行 `npm run typecheck && npm test && npm run build && npm run test:desktop`。

打包应用测试：设置 `IMPORTANT_DAYS_EXECUTABLE` 为对应包内的可执行文件路径，再执行 `npm run test:desktop`。它会新建隔离资料目录并保留结果，应用正常测试模式不发送真实通知。

打包命令：`npm run pack:mac`、`npm run pack:mac:intel`、`npm run pack:win`；全部禁用发布。真实通知测试须单独记录平台、签名和系统响应，不用模拟结果替代实测。
