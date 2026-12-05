# 岁岁

记录亲友的生日、纪念日和喜好，在约定时间轻量提醒的 Mac / Windows 桌面应用。

当前试用版是 v0.1.4，有 Apple 芯片 Mac、Intel Mac 和 Windows 三个安装包，在 [Releases](https://github.com/susu-xdpgq/suisui/releases) 下载，安装步骤写在发布页里。Intel 版只在 Apple 芯片 Mac 上用 Rosetta 转译测过，Windows 版还没在 Windows 上运行过。更新及测试结果见 [进度](docs/progress.md)。

v0.1.0 历史记录： 本地预览版已实现并打包。55 项逻辑测试通过；Mac Apple Silicon 打包应用已通过实际窗口操作、日历导出、备份恢复、重启保留和关闭窗口继续驻留的集成验证。首页标题已按用户反馈改为「那些值得记住的日子」。

Mac arm64 / Intel DMG 和 Windows x64 EXE 位于 `app/release/`。Mac 本地 ad-hoc 签名校验通过，系统已接受测试通知请求；Windows、Intel Mac 实机和 Apple 日历 / Outlook 导入尚未验收。当前是本地预览包，没有正式签名公证或公开发布。完整证据与边界见 [验证报告](docs/validation-v0.1.0.md)。

## 导航

- [首版方案](docs/spec.md)：已确认范围、提醒边界、风险和验收条件。
- [应用说明](app/README.md)：开发、验证、打包命令和使用边界。
- [目录约定](docs/conventions.md)：什么放哪、怎么命名、如何验证。
- [进度](docs/progress.md)与[交接](docs/handoff.md)：当前状态和下一步。
- [项目规则](AGENTS.md)与[协作规则](docs/agent-guide.md)：用户边界与工作方式。

## 目录

- `docs/`：规划、规则、进度、技术决策。
- `app/`：Electron 主进程、React 界面、共享日期逻辑、测试和构建配置。
- `design/`：界面稿、参考和素材。
- `scratch/`：不提交的临时验证资料。

首版目标是分别交付 Mac 和 Windows 本地测试包。源码公开在 [GitHub](https://github.com/susu-xdpgq/suisui)；安装包不进仓库，经用户同意后放在 [Releases](https://github.com/susu-xdpgq/suisui/releases)。CI/CD 和签名凭据配置不包含在本次开发授权内。

## 许可证

[MIT](LICENSE)。
