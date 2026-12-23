# DSH / Magpie 同仓双入口兼容设计

- 日期：2026-12-23
- 状态：已获用户批准，进入实施计划前设计冻结
- 项目：`dsh-trae-pat-pool`
- 目标版本：`v0.17.0`
- 仓库：`https://github.com/Luckyre/dsh-trae-pat-pool`

## 1. 背景与问题

当前包是 DSH Cordis 插件：`main` 指向 `lib/index.js`，通过 `ctx.llm.registerAdapter()` 注册 Trae Provider，并依赖 `@deepseek-ai/dsh-llm`、`@deepseek-ai/schemastery` 和 `@deepseek-ai/cordis`。Magpie 则在自己的 Bun 插件宿主中加载 OpenCode 风格 Provider 插件，要求 `config`、`auth`、`provider.models` 等钩子。两套插件 ABI 不同。

2026-12-23 的真实加载记录显示，Magpie 曾从当前 GitHub 仓库安装本包，但加载 `lib/index.js` 时因缺少 `@deepseek-ai/schemastery` 失败。该失败证明 Git 安装链路可达，不代表仅补依赖即可兼容；即使依赖存在，DSH 的 `apply(ctx)` 和 `LlmAdapter` 仍不是 Magpie Provider 协议。

本机 Magpie 0.1.7137 插件宿主的入口顺序已经核实为 `exports["./server"]` → `main` → `exports["."]`。因此可在同一包内给 Magpie 提供独立入口，同时保持 DSH 原入口不变。

## 2. 目标

1. 同一个 GitHub 仓库和 npm 包同时支持 DSH 与 Magpie。
2. DSH 继续使用现有 `lib/index.js`，现有配置、UI、号池和行为不迁移、不降级。
3. Magpie 通过 `exports["./server"]` 加载独立、无 DSH 运行时依赖的 `lib/magpie.mjs`。
4. 两端共享 Trae 认证、模型目录、请求协议和流事件解析等宿主无关能力，避免复制上游协议实现。
5. Magpie 使用原生多账号，每个账号对应一个 PAT，由 Magpie 负责账号选择、禁用和故障切换。
6. 首个正式版本支持真实 Agent 工作流，而非仅支持普通文本聊天。

## 3. 非目标

- 不在 Magpie 内复刻 DSH 的号池管理页面、会话账单、分享或下一步建议功能。
- 不在 Magpie 单账号内再嵌套一层 PAT 池，避免双重调度和额度归属失真。
- 不让两端自动读取、写入或同步对方的凭据数据库、JWT 缓存、账号健康状态或本地配置。
- 不新建远程仓库，不拆分独立 npm 包。
- 不改变现有 DSH 用户的默认 Provider id、设置命名空间或升级方式。

## 4. 方案比较与决策

| 方案 | 优点 | 缺点 | 决策 |
| --- | --- | --- | --- |
| 同仓双入口 | 核心复用、一个 Git 地址、统一版本、维护成本最低 | 需要验证两个宿主的安装和构建边界 | 采用 |
| 同仓独立子包 | 包边界更清晰、可独立发版 | Git 根目录安装和发布流程更复杂 | 双入口出现不可解决冲突时备选 |
| 独立远程仓库 | 发布隔离最彻底 | 认证、目录和协议需长期双份同步 | 不采用 |

核心决策是“同仓库、同一个包、双入口、双构建产物、共享宿主无关核心”。

## 5. 包入口与目录

`package.json` 保持 `main: "lib/index.js"`，增加：

```json
{
  "exports": {
    ".": "./lib/index.js",
    "./client": "./lib/client.js",
    "./server": "./lib/magpie.mjs",
    "./package.json": "./package.json"
  }
}
```

新增 Magpie 元数据：关键词包含 `magpie`、`opencode`、`opencode-plugin`；Magpie Provider id 使用 `trae-pat-pool`，展示名称使用 `Trae Enterprise (PAT)`。DSH 的默认 Provider id 继续保持 `trae`。

建议源码布局：

```text
src/
├── index.ts                    # DSH 入口，保留 Cordis 注册
├── adapter.ts                  # DSH GenerateOptions / StreamChunk 适配
├── trae/
│   ├── auth.ts                 # PAT → Cloud-IDE JWT，宿主无关
│   ├── catalog.ts              # 路由、推理档位和 Max 元数据
│   ├── catalog-source.ts       # 动态目录及内置快照
│   ├── quota.ts                # 单 PAT 额度查询
│   ├── errors.ts               # 新增：宿主无关错误及分类
│   ├── protocol.ts             # 新增：llm_raw_chat 请求构造
│   ├── events.ts               # 新增：Trae SSE 解码
│   ├── wire.ts                 # DSH 消息/工具映射，不进入 Magpie 包
│   └── pool.ts                 # DSH 号池，不进入 Magpie 包
└── magpie/
    ├── index.ts                # OpenCode 风格插件导出
    ├── provider.ts             # Provider 和模型声明
    ├── auth.ts                 # Magpie 账号与单 PAT 认证
    ├── request.ts              # OpenAI Chat Completions → 公共协议
    ├── stream.ts               # Trae 事件 → OpenAI SSE
    └── usage.ts                # Trae 额度 → Magpie usage
```

只抽取两端真实共享的代码，不为了目录整齐重写整个 DSH 插件。DSH 专属模块不得被 Magpie 构建入口引用。

## 6. 共享核心与错误边界

### 6.1 宿主无关核心

共享核心负责：PAT 换 JWT、JWT 刷新、Trae 身份头、模型目录、Max 与推理元数据、单账号额度、`llm_raw_chat` 请求体和 SSE 事件解码。核心只使用 Bun 与 Node 20 都支持的 Web/Node API，不导入任何 `@deepseek-ai/*` 运行时模块。

`protocol.ts` 接收已经规范化的 Trae 消息、工具、路由、推理档位和上游会话 id，构造请求体；`events.ts` 只负责字节流到 Trae 事件的解码。DSH 与 Magpie 各自负责宿主消息格式到规范化结构的转换，避免把 OpenAI 或 DSH 类型泄漏到核心。

### 6.2 错误模型

新增宿主无关 `TraeError`，至少携带稳定 `code`、人类可读消息、可选 HTTP `status` 和 `cause`。现有 `auth.ts` 等共享模块不再实例化 `LlmError`。

- DSH 边界将 `TraeError` 映射为现有 `LlmError` 语义，保持原错误码和重试行为。
- Magpie 边界将同一错误映射为 OpenAI 风格错误响应和合适的 HTTP 状态。
- PAT/JWT 在一次重新交换后仍被拒绝时才判定认证失效；模型不可用使用 403 或 404，不伪装成 401。
- 额度或速率限制使用 429；上游传输失败使用 502；无效请求使用 400；取消遵循请求 AbortSignal。

## 7. Magpie 插件协议

入口只导出插件函数和 `_internal` 测试对象，避免 Magpie 把辅助函数误当插件执行。插件实现以下钩子：

### 7.1 `config(cfg)`

使用 `??=` 注册 `trae-pat-pool`，不覆盖用户已有配置。API 形状声明为 `@ai-sdk/openai-compatible`，基础地址复用现有 Trae host 的单一来源。模型初始值来自内置目录，登录后由动态目录更新。

### 7.2 `auth.methods`

提供 API key 登录，输入一个 Trae PAT。凭据由 Magpie 原生账号存储管理，本插件不另建持久凭据文件，不记录 PAT、JWT、账号 pin 或完整认证头日志。

### 7.3 `auth.loader(getAuth)`

每次 loader 调用只为当前 Magpie 账号建立闭包状态，包括 PAT 对应的 JWT 缓存和刷新协调；不得使用以 Provider 为键的全局账号状态。返回自定义 `fetch(input, init)`，接收 Magpie 已转换的 OpenAI Chat Completions 请求，经公共核心调用 Trae，并返回流式 `Response`。

同一账号仅允许一次 JWT 刷新重试；插件不执行跨 PAT 号池切换，跨账号调度交由 Magpie。已经产生下游输出后不得静默重放请求。

### 7.4 `provider.models(provider, { auth })`

使用当前账号 PAT 获取真实模型目录，映射 `id`、`name`、`limit.context`、`limit.output`、工具调用、推理能力、variants 和图片能力。目录获取失败时原样返回 `provider.models`，保留已有列表，不伪造空目录或默认成功。

### 7.5 `auth.usage(getAuth)`

查询当前 PAT 的真实企业额度并映射 Magpie `plan`、`user`、`windows`、重置时间和余额字段。未知用量不得写成 `used: 0`；查询失败返回明确 `error` 和空 `windows`，不制造免费或剩余额度。

### 7.6 `chat.headers(input, output)`

本机宿主已证实该钩子可获得 `sessionID`。将宿主会话标识放入内部请求头 `x-trae-magpie-session`，loader 的 fetch 读取后必须从发往 Trae 的请求中删除。该头只用于进程内协议衔接，不发送给上游。

## 8. OpenAI 与 Trae 协议映射

### 8.1 请求

- OpenAI `system`、`user`、`assistant`、`tool` 消息映射为 Trae 对应消息；保留多轮工具调用和 `tool_call_id` 关系。
- OpenAI `tools` / `tool_choice` 映射为 Trae 工具定义；不支持的工具选择形式必须显式返回 400，不得静默改变语义。
- `reasoning_effort` 经现有 effort ladder 映射到路由支持的档位；模型不支持时沿用既定“忽略不支持档位”语义，并在模型元数据中只宣告真实支持项。
- Max 路由复用目录中的 `maxMarker`、`max_key`、上下文窗口和输出上限规则。
- 图片首版支持 OpenAI data URL 形式的 PNG/JPEG/WebP 输入并转换为 Trae 图片内容；不支持的图片来源或媒体类型显式报错，不以“图片已发送”假象降级。
- `model` 始终映射到目录中的真实 Trae route key，不使用显示名猜路由。

### 8.2 流式响应

- Trae `response` 映射为 OpenAI `choices[0].delta.content`。
- Trae `reasoning_content` 映射为 `delta.reasoning_content`，不与正式回答拼接。
- Trae 工具调用按上游 index 聚合，输出 OpenAI `id`、`type: "function"`、`function.name` 和参数增量；跨 chunk 保持 index 与 id 稳定。
- Trae token usage 和缓存字段映射到 OpenAI usage；未知值不填 0 冒充已计量。
- 正常结束输出 `finish_reason` 和 `[DONE]`；工具调用结束映射为 `tool_calls`，长度限制映射为 `length`。
- 上游在下游响应开始前失败时返回对应非 2xx；开始输出后失败时发送结构化 OpenAI error chunk 并终止，不伪造成功文本或静默截断。
- 移除转换响应中的 `content-length` 和 `content-encoding`，防止改写后的流长度不一致。

## 9. 会话、缓存与隔离

上游 conversation id 的派生维度固定为：宿主标识、当前账号稳定指纹、Magpie `sessionID`、实际 route key、推理档位。账号指纹从当前 loader 闭包持有的凭据派生，只保存摘要，不记录原始 PAT。

必须满足：同账号同会话同模型同档位稳定；换账号、模型或档位后隔离；DSH 与 Magpie 即使录入同一 PAT 也不共用上游会话；缺少可靠 `sessionID` 时使用本轮临时会话，不根据用户消息文本猜测稳定身份。

账号配置、JWT 缓存、失败状态和会话映射均按 loader 闭包隔离。不能把“同一 PAT 在两处录入”误解为两份上游额度；两端消费的仍是同一上游账号额度。

## 10. 安全与隐私

1. Magpie 构建产物不得包含 DSH 设置页、号池存储、本机数据库路径或调试探针。
2. 日志不得记录 PAT、JWT、Authorization、完整请求体、工具结果或会话内容。
3. 不增加远程图片抓取、本地文件读取或额外网络端点；请求只发往用户配置的 Trae host。
4. 保持现有隐私审计，发布物不得包含 `.tmp-*`、`accounts.db*`、`settings.json`、`distribution-keys.json` 等本机文件。
5. 真实安装验证使用隔离的 Magpie 测试数据目录，不修改用户正在使用的插件列表和账号配置。

## 11. 构建与发布

构建拆为 `build:dsh` 与 `build:magpie`，`npm run build` 顺序执行两者：

- `build:dsh` 生成 `lib/index.js` 和 `lib/client.js`，保持当前 external 规则。
- `build:magpie` 生成单个 ESM `lib/magpie.mjs`，目标为 Bun 支持的现代 JavaScript，不 external 任何 `@deepseek-ai/*`，不依赖安装脚本现场构建。

三个构建产物继续纳入 Git 和 npm `files`，保证 GitHub 安装与 npm 安装都获得完整入口。CI 在干净检出上执行构建并检查 `git diff --exit-code`，防止源码和产物漂移；增加依赖扫描，确保 Magpie 产物中没有 `@deepseek-ai/` 运行时导入。

版本统一升级为 `v0.17.0`，README 分别给出 DSH 与 Magpie 安装、登录、模型选择和限制说明，CHANGELOG 记录新增 Magpie 支持。发布仍使用当前仓库，不新建远程仓库。

## 12. 测试策略

### 12.1 自动化单元与协议测试

- 共享核心：认证刷新、错误分类、目录回退、请求体、SSE 解码。
- DSH 回归：继续运行现有完整 Node 测试，重点覆盖 auth、pool、wire、adapter、quota 和 UI。
- Magpie 入口：导出形状、`config` 不覆盖用户配置、每账号 loader 隔离、无 DSH 运行时依赖。
- 请求映射：普通消息、多轮工具结果、推理、Max、data URL 图片、无效输入。
- 响应映射：文本/推理交错、工具参数分片、usage、finish reason、上游中途错误、取消和超时。
- 会话：同会话稳定、账号/模型/档位/宿主隔离、缺失 sessionID 不串话。
- 额度：真实字段映射、失败和未知值，禁止假 0。

### 12.2 构建和加载验证

- Node 20 下执行类型检查、全量测试、双构建及产物一致性检查。
- 在隔离 Magpie 环境从本地目录加载插件，确认实际选中 `./server`，Provider 出现且没有 DSH 依赖解析错误。
- 从干净 Git 内容构造安装包，验证发布物包含 `lib/magpie.mjs`，安装阶段不需要构建。
- 在 DSH 测试环境验证原入口仍被选中，现有 Provider、设置页和模型列表正常。

### 12.3 真实验收

真实 PAT 验收与普通单元测试分层记录，至少覆盖：登录、动态模型、普通对话、多轮工具调用、推理、Max、额度、多账号隔离、取消、JWT 刷新、同会话多轮和缓存命中。没有真实凭据时只能声明 mock/加载验证通过，不宣称真实链路验收完成。

## 13. 实施顺序

| 阶段 | 内容 | 阶段通过标准 |
| --- | --- | --- |
| P0 | 最小双入口、独立构建和隔离加载 | Magpie 选中新入口，DSH 原入口不回归 |
| P1 | 抽取共享错误、认证、目录、协议和事件 | 单 PAT 登录、目录和普通流式对话可用 |
| P2 | OpenAI 请求/SSE 完整桥接、工具、推理、Max、会话 | Agent 多轮工具调用和会话隔离通过 |
| P3 | 额度、多账号、错误、取消和超时 | 状态独立、额度真实、异常不静默成功 |
| P4 | 双端全量回归、文档、构建和发布验证 | CI 通过，Git/npm 安装物完整，真实验收单独留证 |

P0 先验证入口，再进行公共核心重构；如果出现无法解决的双入口冲突，退回同仓独立子包，而不是复制到新远程仓库。

## 14. 完成定义

实现完成必须同时满足：

1. 现有 DSH 测试全部通过，用户配置和现有功能无回归。
2. Magpie 独立入口可加载，产物无 DSH 运行时依赖。
3. 普通对话、工具、多轮工具结果、推理、Max、额度、错误和会话隔离均有自动化覆盖。
4. 双构建产物已生成并与源码一致，发布清单不含本机敏感文件。
5. README 与 CHANGELOG 更新，统一版本为 `v0.17.0`。
6. 真实 Magpie 链路若未使用真实 PAT 验收，交付结论明确标记为“自动化及隔离加载通过，真实链路待验收”，不以 mock 结果替代。
