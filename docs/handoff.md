# 交接

## 当前版本

**v0.2.0「一键添加到 Mac 日历」已发布，Mac 上验证过，iPhone 由用户确认能响。** 以后提交、推送、发布仍要先问。安装包在 `app/release/v0.2.0/`，内容、验证和没验证的见 [进度](progress.md) 最上面一条。

- 签名证书 `Suisui Self-Signed` 在用户这台 Mac 的登录钥匙串里。2026-12-17 已导出一份带密码的 `.p12` 备份，核对过私钥在里面、密码能打开；但备份也只在这台 Mac 上，没有异地副本，以后有合适的地方再拷一份。证书丢了的话，用户更新后要重新允许日历权限。
- 真机测日历：`scratch/calendar-real/` 里有启动脚本和检查工具，只动名为「岁岁测试」的日历。应用必须用 `open` 启动，权限才算在岁岁头上。
- 在 zsh 里查系统日志要写全 `/usr/bin/log`，直接写 `log` 会调到 zsh 自带的命令，什么都查不到。
- 提交说明不能带 `Co-Authored-By: Claude`，由本机 `.git/hooks/commit-msg` 和 `pre-push` 拦。

应用名「岁岁」（原暂名「重要日子」），已发布的最新版是 v0.2.0，两个 Mac 安装包在 `app/release/v0.2.0/` 的 `arm64/`、`intel/` 里；GitHub 的 [Releases](https://github.com/susu-xdpgq/suisui/releases)（标为预发布）只放两个 Mac 包。Windows 包 2026-12-15 经用户同意从 v0.1.3 和 v0.1.4 撤下，本地保留在对应版本的 `windows/` 里，恢复条件见 [路线图](roadmap.md)。v0.1.3 到 v0.1.5 的发布页和产物保留。v0.1.1 的三平台产物还在 `app/release/v0.1.1/`。改动和验证见 [进度](progress.md)。

- v0.1.5 相对 v0.1.4：系统通知带上 TA 的喜好，README 和 spec 重写。
- v0.1.6 相对 v0.1.5：修好了 Outlook 丢提醒、改成当天提醒不生效、错过的提醒没提示、日历带出生年份四个问题，见 [进度](progress.md) 2026-12-15。日历文件还没在 Outlook 和 Apple 日历里实际导入过。
- 验证 Mac 通知不能只看 Electron 的 `show` 事件：系统没授权时它也会触发。要亲眼看到横幅，或查系统日志里的 `Presenting … as banner`。
- v0.1.4 相对 v0.1.3 只把 Mac 安装窗口照「拾影」改成带箭头和中文说明的样子，2026-12-06 经用户同意推送并发布。背景图由 `app/scripts/make-dmg-background.swift` 生成。

- 2026-12-02 的表单小修、12-04 的方向 A 界面改版和改名换图标，都已包含在 v0.1.3 里。这些改动已提交 Git，并推到公开仓库 [susu-xdpgq/suisui](https://github.com/susu-xdpgq/suisui)。
- 界面规则见 [桌面界面约定](../design/ui/desktop.md)，图标素材和重新生成方法见 [app-icon](../design/assets/app-icon/README.md)，哪些内部标识保留旧名见 [ADR-0003](decisions/0003-rename-suisui.md)。
- 2026-12-15 已从 v0.2.0 DMG 装到 `/Applications/岁岁.app`（0.1.6 在废纸篓里，叫 `岁岁 0.1.6.app`），资料在 `~/Library/Application Support/岁岁`。以后重新打包要重装一次，装之前先退出正在运行的岁岁。
- 本机升级到 0.2.0 后，「设置 → 发送测试」已确认弹出 macOS 横幅。经用户确认，现有日子已添加至 iCloud 的「岁岁」日历，并已在 Mac「日历」中核对。
- 待验：Intel Mac 和 Windows 实机验证（Intel 包到 v0.1.5 为止只在 Apple 芯片 Mac 上用 Rosetta 跑过桌面测试，v0.1.6 没运行过；Windows 包没运行过，安装、托盘、通知和开始菜单都没看过）；菜单栏托盘图标的目视确认，本机菜单栏太满看不到。
- Windows exe 图标：`win` 配置已从 `signAndEditExecutable: false` 改成 `signExecutable: false`，只跳过签名、照常写资源。electron-builder 26 用纯 JS 的 resedit 改 exe，Mac 上不需要 wine。读 PE 资源核对过：`岁岁.exe` 里有 9 档图标和「岁岁」版本信息（0.1.3、0.1.4 都核对过），但没在 Windows 上看过实际显示。
- Windows 已知问题：安装文件夹叫 `important-days`，因为中文产品名不符合打包器的命名规则。用户自选的目录路径里如果已经含 `important-days`，卸载时会连同那个目录里原有的文件一起删。是否改成不让选目录，等 Windows 实测时一起定，见 [进度](progress.md) 2026-12-05。
- 2026-12-04 经用户同意移到废纸篓：旧资料文件夹 `~/Library/Application Support/重要日子`（只有缓存）、从没用过的 `release/v0.1.2/`。`release/v0.1.1/` 留作历史产物。

## v0.1.0 历史记录

项目在 `/Users/susu/Codex/important-days`，暂名“重要日子”。用户已于 2026-10-22 确认按方案开发第一版。v0.1.0 本地预览版已实现并完成本机验证与三种架构打包；双平台实机与日历客户端验收尚有缺口，详见 [验证报告](validation-v0.1.0.md)。

用户最终选择 **Mac 和 Windows 都支持**；之前的单 Mac 选择已被替代。用户明确拒绝礼物准备状态、确认完成和持续催办。

同时提供 **系统通知 / 添加到日历**，按日子选择一种。[Spec v1.0](spec.md) 是已确认范围。当时日历只有一次性 `.ics` 导出；0.2.0 起 Mac 上直接写进系统日历，见 [ADR-0005](decisions/0005-native-mac-calendar.md)。

## 已实施与验证

- Electron + React + TypeScript 的共享桌面界面、亲友及多个日子编辑、自由备注、公历/农历计算、近期列表、系统通知调度、日历导出及本机备份恢复已实现。
- 36 项日期、ICS 与输入校验测试，以及 19 项存储和调度测试已通过；`npm run typecheck` 和 `git diff --check` 已通过。后续代码修改须重跑相关验证。
- 存储已修复导入前备份与并发保存的竞争问题，并统一 20 MB 读写上限；对应回归测试通过。
- Electron 开发运行与最终签名 Mac arm64 打包应用的实际界面集成验证均通过，包含资料录入、持久化、备份、ICS 和关闭窗口驻留。测试只使用隔离虚构资料。
- 通知错误状态刷新已修复。Mac 包从 identity:null 改为 identity:"-"、hardenedRuntime:false，仅使用本地 ad-hoc 签名，无证书/私钥；严格签名校验通过。原生通知请求收到 show 事件，未目视确认横幅。
- Mac arm64 / x64 DMG 和 Windows x64 EXE 已生成于 `app/release/`。Windows 与 Intel Mac 未实机验证；Apple 日历 / Outlook 实际导入、提醒时间及重复导入行为尚未验收。
- 用户反馈原首页大标题不好，已改为「那些值得记住的日子」，24 px、自然排版。

## 接续顺序

1. 阅读根目录 `AGENTS.md`、[spec.md](spec.md)、[conventions.md](conventions.md) 和 [progress.md](progress.md)，检查 Git 当前修改，保留正在集成的工作。
2. 优先根据用户试用反馈迭代；源码修改后执行对应检查并重建受影响的安装包。
3. 在具备目标环境和用户授权后，补充 Windows / Intel Mac 实机及 Apple 日历 / Outlook 客户端验收，不把交叉构建当作实机验收。
4. 正式分发前另行处理开发者签名、公证、Windows 图标资源编辑和下载体验；不要自行配置密钥、CI/CD、推送或发布。

## 不要误解

- 没有手机/PWA任务；目前方向是双平台桌面应用。
- 源码已于 2026-12-04 经用户同意推到公开仓库 [susu-xdpgq/suisui](https://github.com/susu-xdpgq/suisui)（远程名 `origin`）。许可证是 MIT。以后每次推送和发布仍要先问；未授权修改 CI/CD 或安装全局依赖。
- 项目依赖已安装并用 `app/package-lock.json` 固定；没有安装全局依赖。
- Electron + TypeScript + React、本地 JSON 已成为实现，决定见 [0002-cross-platform-desktop.md](decisions/0002-cross-platform-desktop.md)。
- 不能用 Mac 上的构建成功代替 Windows 的安装和通知验收。
- 系统通知需要应用后台运行；加进日历后由日历负责，手机提醒依赖 iCloud 同步和手机的通知设置，岁岁看不到手机有没有响。
- 岁岁只动自己的「岁岁」日历。日历实测只用虚构日程、只写「岁岁测试」，事先告诉用户，不碰用户的其他日程。
- `scratch/test-data/` 与 `scratch/desktop-tests/` 的测试资料保留供复查，不提交、不擅自删除。隔离测试模式不发送真实通知。

最近更新：2026-12-15（v0.2.0 一键添加到日历，已发布，本机也是 0.2.0）。
