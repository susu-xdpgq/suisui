# 岁岁 · 桌面应用

Mac 本地应用（Windows 代码和打包配置保留，安装包暂停提供）。亲友资料、公历和农历生日、纪念日、自由备注，以及系统通知 / 添加到日历两种提醒方式。

## 开发

需要 Node.js 22.12 及以上。本仓库不要求安装全局依赖。

```sh
npm ci --cache ../scratch/npm-cache
npm run typecheck
npm test
npm run build
npm start
```

源码目录见 [目录约定](../docs/conventions.md)。主进程是 `src/main/`，共享计算在 `src/shared/`，界面在 `src/renderer/`，写 Mac 日历的 Swift 组件在 `native/`。在 Mac 上构建需要 Xcode 命令行工具（`swiftc`、`lipo`）。

## 验证与打包

```sh
npm run test:desktop
npm run pack:mac
npm run pack:mac:intel
npm run pack:win
```

`test:desktop` 使用 `scratch/desktop-tests/` 的隔离虚构资料，不访问已有亲友数据；日历用资料目录里的 `fake-calendar.json` 代替，不碰系统日历。测试文件选择器被替换为隔离目录，但实际 IPC、磁盘保存、日历导出和重启都会运行。

可通过 `IMPORTANT_DAYS_EXECUTABLE` 指向打包后的应用可执行文件，复用同一套桌面集成验证。最新结果见 [进度](../docs/progress.md)，v0.1.0 的完整验证见 [验证报告](../docs/validation-v0.1.0.md)。

安装包生成在 `release/`，不进仓库。Windows 安装包能构建，但还没在 Windows 上运行过。系统通知和日历需要在目标系统分别验证。

Mac 包用钥匙串里的自制证书 `Suisui Self-Signed` 签名（`scripts/sign-mac.mjs`），这样更新后日历权限还在；找不到证书会停下报错。没有这张证书的人可以自己建一张同名的代码签名证书。hardened runtime 关着，没有做 Developer ID 签名和公证，所以第一次打开仍要在系统设置里放行。理由见 [ADR-0005](../docs/decisions/0005-native-mac-calendar.md)。

## 提醒和资料

- 系统通知的正文带上 TA 喜好的第一行（`src/shared/notice.ts`），写进 Mac 日历的备注也带这一行；导出的日历文件不带。
- Mac 上「允许通知」关着时，Electron 仍会触发 `show` 事件，应用会把这次提醒记成已发出。验证通知要亲眼看到横幅，不能只看事件。
- 系统通知需要程序留在菜单栏/托盘运行；完全退出、关机或休眠时不承诺准时提醒。
- Mac 上选「添加到日历」的日子，由 `native/calendar-helper.swift` 写进专用的「岁岁」日历，保存、恢复备份、启动和过零点时整体比对一次（`src/shared/calendar-sync.ts`）。日历标识存在资料目录的 `calendar-link.json`。手机提醒依赖 iCloud 同步和手机的通知设置。
- 组件要由 `open` 或访达打开的应用来调用，系统才会把权限算在岁岁头上；从终端启动的开发版，权限算在终端头上。
- 没有日历权限时（以及 Windows 上）可以导出 `.ics` 自己导入。这是一次性快照，以后修改不会跟着变。提醒写成相对日程开始的分钟数，按日历所在设备的当地时间响；Outlook 会把「当天」的提醒改到前一天，见 [方案](../docs/spec.md)。
- 数据在应用设置中显示的本机目录；导出备份可以转移到另一台电脑。恢复前自动保留旧资料副本。
- 开发测试可设置 `IMPORTANT_DAYS_DATA_DIR` 指向独立目录；此模式不会发送真实通知，日历也是假的。真机验证日历时再加上 `IMPORTANT_DAYS_REAL_CALENDAR=1`，会写进系统里名为「岁岁测试」的日历。
