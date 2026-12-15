# ADR-0004：日历提醒用相对日程开始的分钟数

- **状态**：已采纳（取代 [ADR-0002](0002-cross-platform-desktop.md) 中「绝对 UTC 提醒」一句）
- **日期**：2026-12-15

## 背景

导出的 `.ics` 原来把提醒写成绝对时间（`TRIGGER;VALUE=DATE-TIME:…Z`）。微软文档写明 Outlook 会忽略这种写法，用户导入后收不到提醒。

## 候选方案

| 方案 | 优点 | 缺点 |
|------|------|------|
| A：继续用绝对时间 | 换时区后仍在导出时定下的那一刻响 | Outlook 忽略整个提醒 |
| B：用相对开始的分钟数，如提前 7 天 9 点写成 `-PT9540M`，当天 9 点写成 `PT540M` | Outlook 认；标准写法 | 按设备当地时间响；Outlook 只取分钟数的绝对值，「当天 9 点」会变成前一天 15 点 |
| C：两种各写一条 | 两边都有能认的一条 | 认两种写法的日历会响两次 |

## 决定

选 B，每个日程只写一条提醒。分钟数取实际相差的时间，不用「天数 × 1440」：夏令时切换那天只有 23 或 25 小时，按天写时，各家日历的理解也不一样。

## 后果

- 正面：提前 1 天及以上的提醒，按文档在 Outlook 里时间正确。人到了别的时区，提醒仍在当地的设定钟点响；只有两地夏令时切换日期不同、提醒又正好跨过切换日时，可能差一小时。
- 负面 / 代价：Outlook 没有「日程开始之后提醒」，「当天」的提醒会提早。导出窗口和 README 都写明，请用户改用提前 1 天。
- 后续需要注意：以上依据是微软文档，Outlook 和 Apple 日历都还没实际导入验证。已经导入的旧日程不会自动变，要重新导出。

## 来源

- [MS-OXCICAL] VALARM：https://learn.microsoft.com/en-us/openspecs/exchange_server_protocols/ms-oxcical/9710b22c-ba2e-4581-be59-e143a952708a
- [MS-OXCICAL] 附录 A（注 262）：https://learn.microsoft.com/en-us/openspecs/exchange_server_protocols/ms-oxcical/afb90409-bcd2-4a44-9f1e-ca9340ec0508
