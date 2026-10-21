# 交接

## 当前状态

项目在 `/Users/susu/Codex/important-days`，暂名“重要日子”。目前只有规则和首版方案，没有功能代码。

用户最终选择 **Mac 和 Windows 都支持**；之前的单 Mac 选择已被替代。用户明确拒绝礼物准备状态、确认完成和持续催办。

## 接续顺序

1. 阅读根目录 `AGENTS.md` 和 [spec.md](spec.md)。
2. 查看用户是否已确认方案；当前还没有对技术提案和大改实施的明确确认。
3. 确认后先补全 [conventions.md](conventions.md) 的源码/测试布局及真实命令，再初始化 `app/`。
4. 优先验证系统通知和打包；Windows 尚无已确认的实机验证环境。

## 不要误解

- 没有手机/PWA任务；目前方向是双平台桌面应用。
- 未授权 git push、公开发布、修改 CI/CD 或安装全局依赖。
- 现有 Node/npm 可用，未新增依赖。
- 建议技术路线是 Electron + TypeScript + React，本地 JSON；这是待确认提案，尚未成为实现事实。
- 不能用 Mac 上的构建成功代替 Windows 的安装和通知验收。

最近更新：2026-10-22。
