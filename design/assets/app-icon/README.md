# 应用图标：像素纸杯蛋糕

岁岁的 Dock、窗口、安装包图标、菜单栏托盘和界面左上角的品牌标记，都由这里的素材生成。

| 文件 | 内容 |
|------|------|
| `source-ai.png` | 原始参考图：2026-12-04 用 Codex 的出图功能生成，用户从 12 个像素风方案中选定第 9 个。只作参考，不直接进安装包 |
| `sprite-large.png` | 30×40 主像素图。按原图的格子重新整理：去掉杂点、对齐条纹、保持左右对称。大尺寸图标用它 |
| `sprite-16.png` | 16×16 小尺寸版，32px 及以下的图标和界面品牌标记用它 |
| `tray-template-16.png` | 16×16 macOS 菜单栏模板图，只有黑色和透明 |

原图提示词的要点：macOS 应用图标，像素风，32×32 风格的纸杯蛋糕，插一支点着的蜡烛，周围有几颗像素星星，深海军蓝圆角方块底，调色板不超过 8 色。

## 重新生成

改了像素图之后，在 `app/` 下运行：

```bash
swift scripts/make-icons.swift resources ../design/assets/app-icon
```

这条命令会改写 `app/resources/` 里的这些文件：
- 图标集 `icon.iconset/`、`icon.png`
- 用系统自带 `iconutil` 合成的 `icon.icns`
- 多尺寸 `icon.ico`（16–256 共 9 档）
- 菜单栏模板图 `trayTemplate.png`、`trayTemplate@2x.png`
- Windows 托盘图标 `tray.ico`

规则：
- 底板按 Apple 图标网格画：主体占画布 824/1024，圆角 185/1024，颜色 `#010F52`。
- 像素画只按整数倍放大，所以大尺寸的边缘是硬的；只有 16px 和 20px 两档是平滑缩小。
- 界面左上角的品牌标记直接引用 `sprite-16.png`，构建时内嵌进页面，不用重新生成。
