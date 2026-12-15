# 岁岁 · 桌面应用

Mac 本地应用（Windows 代码和打包配置保留，安装包暂停提供）。亲友资料、公历和农历生日、纪念日、自由备注，以及系统通知 / 日历导出两种方式。

## 开发

需要 Node.js 22.12 及以上。本仓库不要求安装全局依赖。

```sh
npm ci --cache ../scratch/npm-cache
npm run typecheck
npm test
npm run build
npm start
```

源码目录见 [目录约定](../docs/conventions.md)。主进程是 `src/main/`，共享计算在 `src/shared/`，界面在 `src/renderer/`。

## 验证与打包

```sh
npm run test:desktop
npm run pack:mac
npm run pack:mac:intel
npm run pack:win
```

`test:desktop` 使用 `scratch/desktop-tests/` 的隔离虚构资料，不访问已有亲友数据或外部日历。测试文件选择器被替换为隔离目录，但实际 IPC、磁盘保存、日历导出和重启都会运行。

可通过 `IMPORTANT_DAYS_EXECUTABLE` 指向打包后的应用可执行文件，复用同一套桌面集成验证。最新结果见 [进度](../docs/progress.md)，v0.1.0 的完整验证见 [验证报告](../docs/validation-v0.1.0.md)。

安装包生成在 `release/`，不进仓库。Windows 安装包能构建，但还没在 Windows 上运行过。系统通知和日历导入需要在目标系统分别验证。

Mac 本地预览包使用 ad-hoc 签名（不读取开发者证书或私钥），并关闭仅供正式签名配置的 hardened runtime。公开分发前仍需单独配置 Developer ID 签名、公证和相应权限。

## 提醒和资料

- 系统通知的正文带上 TA 喜好的第一行（`src/shared/notice.ts`），日历文件不带喜好。
- Mac 上「允许通知」关着时，Electron 仍会触发 `show` 事件，应用会把这次提醒记成已发出。验证通知要亲眼看到横幅，不能只看事件。
- 系统通知需要程序留在菜单栏/托盘运行；完全退出、关机或休眠时不承诺准时提醒。
- 日历导出后，需自己打开 `.ics` 并选择账户确认导入。手机提醒依赖同步账户与通知设置。
- 日历是一次性快照，修改资料、切换提醒方式、移除亲友不会自动修改外部日程。提醒写成相对日程开始的分钟数，按日历所在设备的当地时间响；Outlook 会把「当天」的提醒改到前一天，见 [方案](../docs/spec.md)。
- 数据在应用设置中显示的本机目录；导出备份可以转移到另一台电脑。恢复前自动保留旧资料副本。
- 开发测试可设置 `IMPORTANT_DAYS_DATA_DIR` 指向独立目录；此模式不会发送真实通知。
