# decisions —— 架构决策记录(ADR)

> ADR = Architecture Decision Record。每做一个**以后会被反复追问"当初为什么这么选"**的决定,就在这留一条。
> 一个决策一个文件,编号递增。复制 [`_template.md`](_template.md) 开始。

## 为什么要这个

开发到中期一定会问:「当初为什么选 X 不选 Y?」没记录就会反复纠结、甚至推翻重来。写下来,决策就有了"判例"。

## 决策清单

| 编号 | 决策 | 状态 | 日期 |
|------|------|------|------|
| [0001](0001-record-architecture-decisions.md) | 采用 ADR 记录架构决策 | 已采纳 | 2026-10-22 |
| [0002](0002-cross-platform-desktop.md) | 共享桌面实现（Electron + React + TypeScript） | 已采纳 | 2026-10-22 |
| [0003](0003-rename-suisui.md) | 改名「岁岁」，内部标识沿用旧名 | 已采纳 | 2026-12-04 |
| [0004](0004-relative-calendar-alarms.md) | 日历提醒用相对日程开始的分钟数 | 已采纳 | 2026-12-15 |
| [0005](0005-native-mac-calendar.md) | Mac 上直接写系统日历，用自制证书签名 | 已采纳 | 2026-12-15 |

> 状态:提议中 / 已采纳 / 已弃用 / 被取代
