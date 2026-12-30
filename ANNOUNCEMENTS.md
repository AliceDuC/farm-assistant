# 农场助手公告管理

公告配置：[`announcements.json`](./announcements.json)。正式网页和开发者模式的只读公告列表从此文件读取，不需要服务器或 GitHub Token。

## 现有公告

| 编号 | 内容 | 生效 | 过期 | 展示范围 |
| --- | --- | --- | --- | --- |
| N20261227001 | 优化导入闹钟逻辑 | 2026-12-27 00:00 北京时间 | 不自动过期 | 全体用户 |
| N20261231001 | 2027 元旦活动公告 | 2026-12-30 23:10 北京时间 | 2026-12-31 07:00 北京时间 | 元旦主题（开发者或节日锁定） |

## 字段和生命周期

- `id`：唯一不可重用的编号，格式 `NYYYYMMDDNNN`，如 `N20261231001`。**发布新公告必须使用新编号**，否则已读用户不会重新收到提醒。
- `title`：开发者公告列表标题。
- `template`：公告内容的 DOM 模板 ID；现有 `alarmNoticeDialog` 和 `farmNYNotice` 在 `index.html` 内。更改正文时，也要修改对应模板。
- `audience`：`all`（所有用户）或 `newyear`（元旦主题且开发者模式/节日锁定）。
- `enabled`：`false` 时立即停止自动展示（配置仍留在开发者列表）。
- `priority`：多个未读公告同时有效时按数值从高到低展示。
- `startsAt` / `expiresAt`：带时区的 ISO 8601 时间字符串（建议 `+08:00`），空值 `null` 表示不限制。到达过期时间后自动停止展示；已打开的自动弹窗也会结束。
- `legacyId`：旧公告原编号，仅供人工追溯。已读迁移逻辑在 `index.html` 的公告管理脚本中。

## 已读记录与清理

- 用户本地仅存 `localStorage.farmNoticeReadIdsV1`（公告 ID 的字符串数组），不存公告正文、图片或历史快照。
- 关闭公告后保存 ID；同一公告不再自动弹出，但开发者可从公告管理列表手动查看。
- 每次成功获取目录以及应用运行过程中，自动清理已撤回、已删除或已过期公告的 ID。目录读取失败时不清理，避免网络问题造成重复弹窗。
- 已知旧键 `farmDismissedAnnouncement`、`farmDismissedNewYearNotice`、`farmNYNotice2027Dismissed`、`farmNYNotice2027PublicDismissed` 会迁移到新公告编号。
- 配置文件仍会保留过期条目供开发者查看；**不会自动删除 GitHub 仓库文件内容**。可以按编号要求 AI 移除条目，并视情况删除其独有的模板和 CSS。**绝不重复使用已发布编号**。

## 修改、撤回和删除（由 AI 通过 GitHub 连接器执行）

1. 读取最新 `announcements.json`、相关 `index.html` 片段及 GitHub 主分支 HEAD。
2. 修改内容：保留编号；若只是修正措辞，可以保持编号，若要作为新公告重新推送则另建编号。
3. 暂停：将对应 `enabled` 改为 `false`；限时：设置 `expiresAt`；删除：从 `announcements` 数组移除该条，必要时清理 `index.html` 中的专用模板与样式。
4. 校验 JSON 语法、编号唯一性、时区、起止时间、前端脚本语法；回读提交。
5. 同步 Notion 开发追踪。不要把 GitHub 写入凭证、开发者密码放进网页。开发者公告管理界面**只读**；不是安全认证或服务器管理后台。

网络目录通过 `fetch('announcements.json', {cache:'no-store'})` 获取，Service Worker 对它采取网络请求而非缓存优先。页面构建号和公告 ID 互不关联。
