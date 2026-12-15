# 0002 · 共享桌面实现

- 状态：已采用（用户于 2026-10-22 确认首版方案）
- 范围：本地开发和打包，不含公开发布、CI/CD、全局安装或签名凭据配置。

## 决定

采用 Electron + React + TypeScript，共享资料、日期和界面逻辑；系统通知、托盘和文件操作由主进程提供有限 IPC。界面开启 sandbox/contextIsolation，关闭 Node 集成和远程页面导航。

本地 JSON 采用格式校验、20 MB 统一大小上限、串行更新与原子替换。导入在同一写队列内先保存旧快照；损坏数据不会被空资料覆盖。真实资料在系统用户数据目录，不进入 Git。

农历使用固定版本 lunar-typescript 1.8.6。应用明确支持 1900–2100 年，以香港天文台已知日期交叉验证，不依赖系统农历重复日程的兼容性。

日历文件为具体年份事件，全天日期加一条提醒，提醒的写法见 [ADR-0004](0004-relative-calendar-alarms.md)（最初用绝对 UTC 时间，2026-12-15 改为相对分钟数）。每个事件只有一个 VALARM；一次导入的边界写入日历描述。私人备注不导出。

## 提醒行为

只调度 system 渠道且启用提醒的日子；稳定摘要标识避免重启重复，过去 90 秒之外的触发不补发。calendar 渠道不被应用通知；Mac 上直接写系统日历，见 [ADR-0005](0005-native-mac-calendar.md)，Windows 仅导出文件。

关闭主窗口后留在菜单栏/托盘。退出和关机后停止应用通知，不自动改开机启动。系统通知支持并不等于用户已授权显示。

## 取舍

一套界面覆盖两个桌面平台，代价是比纯原生程序更大的体积。首版无需服务器；日历自动更新需要另行设计授权对接，不包含在一次性文件导出中。

Mac 和 Windows 包分别标记测试状态。Mac 本机成功不代表 Windows 已实测；不通过关闭系统安全设置来绕过分发签名问题。

（0.2.0 起改用自制证书，见 [ADR-0005](0005-native-mac-calendar.md)。）Mac 本地预览包使用 ad-hoc 签名（`identity:"-"`、`hardenedRuntime:false`），不使用开发者私钥。原未完整签名包的通知失败，补全签名后本机系统接受请求；此结果不等于已经完成正式分发签名和公证。

## 验证来源

- https://www.hko.gov.hk/tc/gts/time/calendar/text/files/T2025c.txt
- https://www.hko.gov.hk/tc/gts/time/calendar/text/files/T2026c.txt
- https://www.rfc-editor.org/rfc/rfc5545.html
- https://github.com/electron/electron/blob/main/docs/tutorial/notifications.md
- https://github.com/electron/electron/blob/main/docs/tutorial/security.md
