# 目录与实现约定

## 当前结构

| 路径 | 内容 | 命名与清理 |
| --- | --- | --- |
| `docs/` | 需求、工作规则、进度、交接与验证说明 | 英文小写文件名；过时内容标记状态，不自动删除 |
| `docs/decisions/` | 已确定的重要技术决策 | `0001-short-title.md` 递增编号；不把未确认建议写成决策 |
| `docs/spec/` | 必要时拆分的详细功能规格 | 英文 kebab-case；主规格链接引用 |
| `docs/images/` | README 用的应用截图 | 只用应用自带的虚构示例，取自 `npm run test:desktop` 生成的 `preview.png`；首页改版后更新 |
| `app/` | 源码、测试、构建配置 | 已按下方实施布局建立；构建产物不提交 |
| `design/references/` | 设计参考与来源 | 素材附来源，避免抓取无关内容 |
| `design/ui/` | 页面稿与交互说明 | 按页面英文名命名 |
| `design/assets/` | 正式使用的视觉素材 | 英文文件名，保留授权说明；应用图标素材在 `app-icon/` |
| `scratch/` | 临时实验和验证资料 | 除 README 外不提交；删除仍须用户授权 |

## 已采用的实现约定

- Mac 和 Windows 共用 Electron + React + TypeScript；只安装项目范围的必要依赖，不安装全局工具。
- 正式源码、测试和构建配置按下方布局维护；技术决定见 [共享桌面实现](decisions/0002-cross-platform-desktop.md)。
- 资料采用本机 JSON 文件，统一 20 MB 上限、格式校验、串行写入和原子替换；没有数据库或迁移流程。
- 启动、测试和打包以 `app/package.json` 的脚本为准。交叉构建只证明产物能够生成，不代替目标平台验收。

## 当前验证

- `git diff --check` / `git diff --cached --check`：空白和补丁检查。
- 逐项检查 Markdown 相对链接、根规则与主要文档是否存在。
- `git check-ignore scratch/ignore-check.txt`：验证实验文件忽略规则。
- 逻辑测试、类型检查和 Electron 实际界面验证分别记录；文件测试不代表日历客户端或系统通知已经实测。

## 实施布局（2026-10-22 已批准后落实）

- `app/src/shared/`：共享类型、农历/日期、ICS 导出和数据校验的纯逻辑。
- `app/src/main/`：Electron 主进程、preload、安全 IPC、本地存储与调度。
- `app/src/renderer/`：React 页面、CSS 与界面图标。
- `app/tests/`：日期、日历文件、数据、调度和应用级验证；正式测试留在这里。
- `app/native/`：Mac 专用的 Swift 组件（写系统日历），构建时编译到 `app/dist/native/`。
- `app/scripts/`：本地构建、签名与验证脚本；不写 CI/CD。
- `app/resources/`：图标及打包资源；`app/index.html` 是页面入口。
- `app/dist/`：编译输出；`app/release/`：安装包，两者均忽略。构建不主动清空历史产物。
- `app/package.json`：项目依赖与命令；`app/package-lock.json` 固定版本。
- `design/ui/desktop.md`：界面与空状态规范。
- `scratch/`：本次测试专用资料、屏幕截图及诊断输出，不提交。

## 实现与验证命令

在 `app/` 运行：`npm ci --cache ../scratch/npm-cache`（按锁文件安装项目依赖）、`npm run typecheck`、`npm test`、`npm run build`、`npm start`。依赖调整时只在项目中执行 `npm install` 并更新锁文件。

应用级验证：`npm run test:desktop`。它在 `scratch/desktop-tests/` 创建隔离资料目录，运行实际 Electron 界面、IPC、保存和重启流程；文件选择器指向测试目录；这个模式用一个假日历（资料目录里的 `fake-calendar.json`），不碰系统日历。真机验证日历时另设 `IMPORTANT_DAYS_REAL_CALENDAR=1`，只写「岁岁测试」日历，须先告诉用户，并由用户点「允许」。`IMPORTANT_DAYS_DATA_DIR` 模式不发真实系统通知，因此不能据此宣称系统通知已经验收。

图标：改了 `design/assets/app-icon/` 的像素图后，在 `app/` 运行 `swift scripts/make-icons.swift resources ../design/assets/app-icon`，重新生成 `app/resources/` 下的 icns、ico、托盘图等文件。

Mac 安装窗口背景：改了 `app/package.json` 里 `build.dmg` 的窗口尺寸、图标大小或位置后，在 `app/` 运行 `swift scripts/make-dmg-background.swift`，重新生成 `app/resources/dmg-background.png` 和 `@2x`。打包工具会把两张合成高清背景，窗口大小取背景图尺寸。

Mac 签名：打包时用钥匙串里的自制证书 `Suisui Self-Signed` 重新签名（`app/scripts/sign-mac.mjs`），找不到就停下报错。私钥不导出到仓库，理由见 [ADR-0005](decisions/0005-native-mac-calendar.md)。

打包：`npm run pack:mac` 为 Apple Silicon DMG，`npm run pack:mac:intel` 为 Intel DMG，`npm run pack:win` 为 Windows x64 安装程序；均使用 `--publish never`。最终产物须在源文件更新后重建，逐项标记构建与实机结果。

存储测试使用 `scratch/test-data/` 的虚构资料，正式测试不删除临时目录；导出文件可在临时目录做标准解析验证。应用级验证禁止读写真实资料，外部日历添加与清理仍遵循用户授权边界。

主进程只暴露命名 IPC；界面无 Node 访问，启用 context isolation 和 sandbox。数据保存使用串行写队列、格式校验与原子替换；JSON 格式版本不是数据库迁移。导入先备份当前资料，失败不覆盖。

多 Agent 文件所有权：日期 Agent 只写 `app/src/shared/calendar.ts`、`app/src/shared/ics.ts`、`app/src/shared/validation.ts` 和对应测试；界面 Agent 只写 `app/src/renderer/` 与 `design/ui/desktop.md`；存储与调度审查 Agent 只写 `app/tests/storage.test.ts`、`app/tests/scheduler.test.ts`，并在明确委派后整理指定状态文档；根 Agent 负责共享类型、主进程、配置、依赖和集成。其他 Agent 不安装依赖、不改全局配置、不提交 Git。
