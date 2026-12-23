# dsh-trae-pat-pool

同一个包、同一个 Git 地址，同时支持 **DeepSeek Harness** 与 **Magpie**。两端都直接调用 **Trae 企业模型**；账号如何组成、凭据放在哪里由宿主原生管理。

![PAT 号池界面示意](docs/images/pat-pool-overview.png)

> 界面示意（演示数据，属于 DSH 入口）。实际账号、状态和额度以已安装插件为准。

当前版本：**v0.17.0**。

## 两个入口

| 宿主 | 入口 | 使用方式 |
|---|---|---|
| DeepSeek Harness | `main` / `exports["."]` → `lib/index.js` | DSH 设置页管理多 PAT 号池、轮换与故障转移、席位额度和会话账单 |
| Magpie | `exports["./server"]` → `lib/magpie.mjs` | Magpie 原生多账号，每个账号登录一个 PAT；插件提供 Trae Provider、模型目录与用量读取 |

- 两个入口共享无宿主依赖的认证、目录与协议核心，但不会共享凭据、登录、会话、额度或缓存。
- 不新建第二个仓库，也不把 DSH 的号池、账单、分享或建议功能搬进 Magpie。
- 同一个 PAT 即使分别填入 DSH 和 Magpie，也仍消耗**同一个上游账号**的额度，不会变成两份。

## 在 DeepSeek Harness 使用

### 安装

从 [Releases](https://github.com/Luckyre/dsh-trae-pat-pool/releases) 下载 `dsh-trae-pat-pool-0.17.0.tgz`，然后执行：

```sh
dsh plugin --profile desktop add ./dsh-trae-pat-pool-0.17.0.tgz
```

也可以在 DSH 侧栏 **插件 → 添加插件** 选择该安装包。安装后重启 DSH。卸载使用 `dsh plugin --profile desktop remove dsh-trae-pat-pool`。

### 号池与登录

打开 **设置 → 左侧 Trae 号池 → 添加账号**，填入 Trae 企业控制台生成的 PAT，点击 **保存并验证**。只有一个 PAT 也能直接使用；多个 PAT 默认故障转移，也可以改为逐请求轮转。

企业成员如需查看控制台个人用量，可在账号中填写控制台邮箱与密码；管理员如需识别共享池或成员限额，请按[配置说明](docs/CONFIGURATION.md#企业版额度口径)启用企业只读查询。已有 Cloud-IDE JWT 也可以填入 PAT 框，但过期后需要自行更新。

### 界面与额度

1. **号池概览**：账号总数、已配置、已验证可用、冷却/异常、待配置/待验证是不同维度，不相加。
2. **账号卡片**：优先级、PAT 身份、验证状态、冷却原因与额度来源；凭据默认折叠，不批量回显已保存的 PAT。
3. **当前会话账号**：显示“使用中 / 上次使用 / 尚未使用”；自动换号时显示原因，多个会话各自记录。
4. **对话栏额度**：跟随本会话实际使用的账号；额度未知或切换账号时不拿旧账号数字冒充当前账号。

新建对话后，在模型菜单选择 **Trae** 分组的模型。多模态路由支持直接贴图及工具返回截图并标明来源；详情与边界见[已知限制](docs/KNOWN_LIMITS.md#图片)。

DSH 的存量配置、号池模式、凭据存储与现有功能保持原语义，详细说明见[配置与号池模式](docs/CONFIGURATION.md)。

## 在 Magpie 使用

### 安装同一个仓库

Magpie 从同一仓库的 `exports["./server"]` 入口加载独立 ESM 产物，不再进入 DSH 的 `lib/index.js`。用仓库地址安装：

```sh
magpie plugin add github:Luckyre/dsh-trae-pat-pool
```

也可以在 Magpie 的插件管理中使用同一 Git 地址。三个 `lib` 构建产物随仓库与 npm 包交付，安装时不需要现场构建，也不要求存在 `@deepseek-ai/*` 依赖。

### PAT 登录与模型选择

- 安装后在 Magpie 的 Providers／登录入口选择 **Trae Enterprise (PAT)**，按 API key 方式填写 Trae 企业 PAT。每个 Magpie 账号保存自己的 PAT，要使用多个 PAT 时在 Magpie 中登录多个账号即可。
- 模型由当前账号 PAT 读取到的真实目录生成；目录刷新失败时保留已有模型配置，不用空目录覆盖。推理档位来自目录中的 effort，Max 优先使用目录提供的显式模型。
- 请求走 OpenAI 兼容的 `/chat/completions`：支持流式与非流式、文本、推理内容、工具调用及参数分片、usage、结束原因和取消。只对**多模态路线**接收 data URL 形式的 PNG／JPEG／WebP 图片；其他图片形式显式报错，不抓取远程图片或读取本地文件。
- 上游首包前失败返回非 2xx；已经开始输出后失败返回结构化 SSE error 分片并终止，不伪装成正常完成。

### Magpie 的限制与额度口径

- Magpie 不读取 DSH 的凭据库、席位池或会话账单，也没有 DSH 设置页、分享或建议面板；一端的登录不会自动出现在另一端。
- `auth.usage` 只展示真实读取到的字段。普通席位的已知额度包按真实已用／限额映射，未知字段省略，失败返回明确错误和空窗口，绝不写 0 冒充已计量。当前 PAT 属于企业席位时，没有可用的真实企业额度来源会明确提示无法读取，不把公开的个人免费包当作企业额度。
- 上游会话绑定宿主、当前账号的稳定指纹、Magpie `sessionID`、实际模型路线 key 与推理档位。可信 `sessionID` 缺失或为空白时，每轮使用新的临时会话，不根据消息文本猜测会话身份。
- 账号的 JWT 缓存、目录、失败状态和刷新均在各自 loader 闭包内；401／403 只对当前账号强制刷新并最多重试一次，不做跨账号故障转移。

### 隔离验证与数据边界

Magpie 的插件列表、账号登录和缓存由 Magpie 自己保存，和 DSH 的配置、凭据及号池状态完全分离。试用新包、复现问题或验收时，应使用独立的 Magpie 测试数据目录与临时登录状态，不要修改日常使用的插件列表或账号。

本仓库的自动化隔离测试会把 `package.json` 与 `lib/magpie.mjs` 复制到没有 `node_modules` 的系统临时目录，以包名自引用导入 `dsh-trae-pat-pool/server`，再创建插件 hooks，验证选中 `./server`、只导出插件函数且不解析 DSH 运行时依赖。真实宿主验收也应在隔离数据目录加载本地产物副本。

## 安全与隐私

- DSH 的 PAT、JWT、控制台密码与企业应用密钥存入 DSH 凭据库，配置文件只保存引用；状态接口不回传 PAT、JWT、密码或上游原始错误正文。`~/.dsh/.trae-pat-pool.json` 只记录冷却结论与时间，不含凭据。
- Magpie 登录凭据由 Magpie 按账号管理。插件自定义 fetch 丢弃 Magpie／SDK 带来的 Authorization 及其他宿主请求头，只用当前账号的云端会话凭据访问 Trae；不记录 PAT、JWT、Authorization、完整请求体、工具结果或会话内容。
- 发布物只包含白名单文件；CI 检查隐私审计、发行包内容、构建产物一致性与 Magpie 产物的 DSH 运行时依赖。
- 控制台个人用量跟随登录账号；官方成员限额查询会核对企业租户和 PAT 对应的成员身份。

## 开发与验证

```sh
npm install --ignore-scripts
npm run typecheck
npm test
npm run build
git diff --exit-code -- lib/index.js lib/client.js lib/magpie.mjs
```

`build:dsh` 生成 DSH 入口并复制客户端脚本，`build:magpie` 生成自包含 ESM `lib/magpie.mjs`。测试覆盖共享核心、Magpie 协议与钩子、跨账号／跨宿主隔离、DSH 全量回归、发行包白名单与隐私审计。没有真实 PAT 时只能确认自动化与隔离加载，真实上游对话、企业额度和真实账号安装仍需单独验收。

## 更多文档

- [配置与号池模式（DSH）](docs/CONFIGURATION.md)
- [开发说明与发版后市场同步](docs/DEVELOPMENT.md#社区市场同步)
- [路线图](docs/ROADMAP.md)
- [已知限制](docs/KNOWN_LIMITS.md)
- [方案 A 验证记录](docs/superpowers/specs/2026-11-28-pat-pool-ui-verification.md)
- [Magpie 双入口设计](docs/superpowers/specs/2026-12-23-magpie-dual-entry-design.md)

## License

MIT · 成员限额与会话用量采用 TRAE 企业版 OpenAPI。模型调用及个人控制台接口随上游客户端协议更新。
