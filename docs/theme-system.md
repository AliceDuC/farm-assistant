# 农场助手主题设计系统

新增组件只使用语义变量：--theme-bg、--theme-surface、--theme-text、--theme-muted、--theme-border、--theme-control、--theme-primary、--theme-on-primary、--theme-accent、--theme-selected、--theme-disabled-opacity、--theme-radius、--theme-shadow。

当前兼容层位于 index.html 的 farmThemeComponentCoverage，沿用六主题现有 profile 配色。新增主题须提供 profile-card/ink/control/border/muted/accent/action/action-ink，并设置 theme-bg；需要时覆盖 theme-radius/shadow。primary 可为渐变，不能用作 color。语义警告、认证、称号、游戏素材及原生菜单允许独立颜色。

新增组件样式应放入标记 farmThemeComponentCoverage 或独立标记 data-theme-component 的 style，禁止硬编码颜色（语义例外须注释）。旧 CSS 尚未全部迁移，不能声称全站已通过。发布前人工验收六主题深浅色、横竖屏、极简强调色。