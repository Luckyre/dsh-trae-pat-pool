# Changelog

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.17.0] - 2026-12-23

### Added

- 同一个包、同一个 Git 地址支持 DeepSeek Harness 与 Magpie 双入口：DSH 继续使用 `main` 的 `lib/index.js` 和多 PAT 号池；Magpie 通过 `exports["./server"]` 加载独立构建的 `lib/magpie.mjs`，无需安装 DSH 运行时依赖。
- Magpie Provider `Trae Enterprise (PAT)`：每个账号一个原生登录，独立闭包持有 JWT、目录与失败状态；同账号只刷新重试一次，不跨账号故障转移，不重放已有输出。
- Magpie OpenAI 兼容 `/chat/completions` 流式与非流式转换：文本、推理、工具调用与参数分片、usage、finish reason、取消传播；首包前错误返回非 2xx，已输出后错误发送结构化错误分片并终止。
- Magpie 模型目录由当前 PAT 的真实上游目录刷新，失败保留既有目录；推理档位映射真实 effort，Max 使用目录中的显式模型或上游 Max 标记。
- 会话绑定宿主、账号稳定指纹、Magpie `sessionID`、实际 route key 与推理档位；缺失或空白 `sessionID` 使用本轮临时会话，DSH 与 Magpie 不共用上游会话。
- `auth.usage` 只展示真实额度数据：普通席位按已知字段映射，未知值省略而非写 0；企业席位在无真实企业额度来源时明确返回错误与空窗口，不把公开个人免费包当企业额度。

### Changed

- 抽出无宿主依赖的共享 Trae 认证、目录、请求体、错误、事件解码与工具 schema 核心；DSH 适配器在边界把共享错误映射回 `LlmError`，保留错误码、状态与原因。
- 版本统一为 `0.17.0`，`build:dsh` 与 `build:magpie` 分开构建且三个 `lib` 产物继续纳入 Git 与 npm 包；CI 检查产物与源码一致，并拒绝 Magpie 产物中的 `@deepseek-ai/` 运行时依赖。
- README 分列 DSH 与 Magpie 的安装、PAT 登录、模型选择、额度与限制说明。

### Tests and compatibility

- 新增共享核心、Magpie 协议、钩子集成、双账号及跨宿主会话隔离测试，并保留原有 DSH 回归与发行包文件/隐私审计。
- 验证范围为自动化、双入口构建与无 DSH 依赖的隔离加载；未提供真实 PAT，真实 Trae 上游的 Magpie 对话、企业额度与真实账号安装链路待验收。

## [0.16.3] - 2026-12-07

- 修复 `read_image` / 截图等工具结果中的已解析图片仍被替换成 `[image omitted]`：图片经标明工具调用来源的 user 消息发送，保留原工具正文。
- 图片消息在整批工具回复完成后追加，避免拆断并行调用；孤儿、重复或旧工具结果降级时也保留自己的图片。
- 用户或工具结果中部分附件读取失败时，逐图保留缺图占位，不再因为另一张图成功而静默丢失失败图说明。
- 增加图片批次、逆序回复、多图、孤儿、重复、空 ID、缺图及实际 adapter 请求体的回归。图片转发与上游视觉准确率分别验证，不承诺验证码识别。

## [0.16.2] - 2026-12-03

- 增加 `npm run market:sync`：核实正式 Release、标签清单与版本化附件后预览社区目录变更；加 `--apply` 创建或复用收录更新 PR，只修改本插件的 `tarball`。
- 拒绝降级、草稿、预发行、缺失或错配的附件及包含无关改动的同步分支；失败重跑复用同一分支，避免重复提交。
- 开发说明补充发版后的市场同步步骤。插件运行行为不变。

## [0.16.1] - 2026-12-03

- 并发会话账单的回归用例改用 Node 20 支持的 Promise 写法。

## [0.16.0] - 2026-12-02

- 企业额度区分共享池状态、成员限额和控制台个人用量。管理员可启用只读 OpenAPI，席位经成员身份核对后显示适用的限额与单位。
- 可按需查询当前成员在上游会话中的消耗来源，区分基础、超额、混合与企业自定义模型。此能力需要单独授权读取会话统计。
- 用量明细缺失时保留已知限额，并以未知显示已用或剩余。额度诊断使用固定提示，避免在界面展示上游原文。
- 为暂存区、Git 历史和发行包增加离线密钥检查。发行包额外核对文件白名单。

## [0.15.1] - 2026-11-28

### Documentation

- README 重排为新用户入口：一张界面示意、三步上手、最常见选择和安全边界；配置、开发、路线图与已知限制拆分到 `docs/`。
- 新增 `docs/images/pat-pool-overview.png` 界面示意图，明确标注为演示数据。

## [0.15.0] - 2026-11-28

### Added

- PAT 号池方案 A：号池总览、已配置/已验证可用/冷却异常/待配置待验证统计、折叠账号卡片和需关注筛选。
- 逐账号验证与安全状态接口；PAT 兑换和直接 JWT 的服务器鉴权验证分别取证，状态读取不发聊天、不推进轮转。
- 按会话与请求记录实际使用账号、请求阶段及自动换号原因；对话输入栏区分使用中与上次使用，设置页显示最近请求所属会话。
- 按实际账号定向读取额度，查询失败仍保留账号标识；旧主账号和全号池额度接口保持兼容。

### Changed

- PAT、控制台邮箱与密码改为明确保存。保存状态与上游验证结果分开，保存失败保留输入并支持重试；迟到响应不能清除新输入。
- 账号卡片默认收起凭据编辑，保留优先级与管理入口；所有新增界面文案覆盖中文和英文，并沿用 DSH 主题。

### Fixed

- 流式请求失败归因到该请求实际使用的账号，避免并发会话通过全局最近账号污染冷却状态。
- 账号切换时丢弃旧额度和旧会话状态响应，避免把主账号或上一账号的额度显示成当前账号额度。

### Compatibility and verification

- 保留旧单 PAT 配置、故障转移及轮转策略；本分支不改变图像转发策略。
- 新增状态、凭据编辑和并发请求回归。自动化测试与真实 GUI/真实上游验收分别记录，模拟测试不代表已安装到当前 DSH。

## [0.14.5] - 2026-11-27

### Documentation

- 记录 Trae 企业端点、`DeepSeek-V4.1-Flash-1017__max` 的 A/B/C 图片探测观测：三组 HTTP 200；最后一次回读仅 user 图片正对照的 reasoning 描述了目标图形，tool 图片组没有相应描述。
- 将 wire 层“上游只接受 user 图片”的绝对断言改为有日期、模型范围与证据边界的兼容策略说明。HTTP 接受不等于视觉理解，单次阴性结果不能定位丢图层级或覆盖所有模型。
- 新增 `docs/tool-image-observation-2026-11-27.md`，说明提示与刺激不匹配、可见答案为空等实验局限，以及未来重新探测的验收要求。三份本地探索脚本尚未整理为可靠工具，不纳入提交或安装包；本版不增加真实探测调用。
- README 更新安装版本与图片限制说明；安装包包含本更新日志及观测记录。

### Tests

- 加强现有消息翻译回归：同时提供 user 与 tool 的已解析图片映射，断言 tool 图片仍按现有策略省略，正文、占位文本及工具调用配对保留。该测试验证插件策略，不证明上游视觉能力。

### Runtime behaviour

- 不改变 tool 图片发送策略、号池或重试行为；继续包含 v0.14.4 的用户图片 target 字段修复。

## [0.14.4] - 2026-11-26

### Fixed

- **多模态图片从未真正发送给模型**（严重）：`prepareImages()` 传给
  `attachments.readImageRequest(ref, target)` 的 `target` 字段名不符合
  `@deepseek-ai/dsh-attachment-local` 的 `validateTarget()` 契约——
  用了 `maxBytes`（应为 `maxImageBytes`）且完全缺少 `imageTargetBytes`。
  由于 `readRequestImageFile()` 第一步就调用 `validateTarget()`，
  每次都会抛 `INVALID_ATTACHMENT_REF`；该异常又被 `prepareImages()` 的
  `catch` 吞掉（只打一条不落盘的 `logger.warn`），导致图片被静默降级为
  `[image omitted]` 占位文本。

  影响面：所有声明为多模态的模型（15/20 条路由）在**任何**含图请求中
  都看不到图片，与具体模型无关。

  修复：

  ```diff
  - const target = { width: 1024, height: 1024, maxBytes: 2 * 1024 * 1024 }
  + const target: ImageRequestTarget = {
  +   width: 1024,
  +   height: 1024,
  +   maxImageBytes: 2 * 1024 * 1024,
  +   imageTargetBytes: 2 * 1024 * 1024,
  + }
  ```

  同时新增导出类型 `ImageRequestTarget`，把契约写在类型里而不是注释里。

### Added

- 回归测试 `adapter: the image request target uses the attachment store's field names`：
  用一个模拟真实 `validateTarget()` 行为的 attachment store 驱动
  `prepareImages()`，断言四个字段齐全、不允许出现 `maxBytes`、
  `imageTargetBytes <= maxImageBytes`，并验证解析出的字节被内联成 data URL。
  该测试在修复前会失败（`maxImageBytes must be a positive integer`），
  修复后通过。

### Known limitations

- `tool` 轮次结果中的图片仍会被本插件替换为 `[image omitted]`；OCR 结果里的文字仍可传递。v0.14.4 未改变该行为。原“上游只接受 user 图片”的绝对描述已在 v0.14.5 校正为有范围与局限的观测，不能视为通用协议约束。

## [0.14.3] - 2026-11-25

### Added

- 账号配对警告：比对 PAT 所属账号与控制台邮箱，不一致时警告。
- 命名空间三处一致性自检 + CI 断言（bundle 入口 id、settings namespace、client）。
- 多席位额度并发查询。

## [0.14.2] 及更早

见 git 历史：`git log --oneline`。
