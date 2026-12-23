# Magpie 双入口兼容实施计划

> 设计基线：[2026-12-23-magpie-dual-entry-design.md](../specs/2026-12-23-magpie-dual-entry-design.md)，提交 `69ad2ef`；实施授权来自用户在 2026-12-23 的“确认，执行计划”。

## 交付与边界

- 同一包同时发布 DSH（`lib/index.js`）与 Magpie（`lib/magpie.mjs`）；版本统一为 `0.17.0`，不建新远程仓库。
- 核心不导入 `@deepseek-ai/*` 运行时模块；DSH 专属号池、设置页、账单、建议不进入 Magpie。
- 每个 Magpie 账号一个 PAT；JWT、目录、会话、失败状态均按 loader 闭包隔离；不复刻号池。无真实 PAT 时只报告自动化与隔离加载通过，真实链路待验收。
- 不动基线中已有的本机未跟踪文件；不提交、不清理它们。

## TDD 实施步骤

- [x] **P0 双入口与构建**
  - 先写 `test/magpie-entry.test.mjs`：入口优先 `exports['./server']`，产物为无 `@deepseek-ai/` 导入的单文件，导出仅插件函数及 `_internal`，默认配置不覆盖用户值。
  - `package.json` 增加 `./server`、Magpie 关键词、files，拆分 `build:dsh` / `build:magpie` / `build`；tsconfig 纳入 `src/magpie`。
  - 构建命令使用 Node 20：`node node_modules/typescript/bin/tsc -p tsconfig.json && node node_modules/esbuild/bin/esbuild ...`（以下均经 `tools.load_workspace_dependencies` 返回的 Node 执行）。
- [x] **P1 共享核心**
  - `test/shared-core.test.mjs` 先测 `TraeError` 的稳定 code/status/cause 与分类、认证失败消息去敏、协议体的 Max/effort、SSE 跨块/多行/`[DONE]`/畸形输入；运行现有 adapter/pool/auth 用例回归。
  - 新建 `src/trae/errors.ts`（无 DSH 依赖、移植 DSH 量词分类正则）；`auth.ts`、`pool.ts` 不再实例化 `LlmError`，`adapter.ts` 在宿主边界映射并保留错误码/status/cause。
  - 新建 `src/trae/protocol.ts`：身份默认与 `traeHeaders`、effort ladder、`requestBody` 单一实现；`adapter.ts` 改为调用。新建 `src/trae/events.ts`：纯 SSE 解析、`traeEvents`、上游错误消息/分类。`wire.ts` 保留 DSH 转换，去除运行时 DSH 导入。
- [x] **P2 Magpie 请求/响应**
  - `test/magpie-protocol.test.mjs`：表驱动覆盖 system/user/assistant/tool、多轮工具结果与 `tool_call_id`、OpenAI tools/tool_choice（仅支持 auto/required/none/指定函数，其他 400）、effort 忽略不支持档位、Max、data URL PNG/JPEG/WebP，拒绝远程 URL/非图片/缺失数据。
  - 新建 `src/magpie/catalog.ts` 或 `request.ts` 中的路由解析：始终从目录按 id 查真实 `key/configName`；不猜模型。
  - `src/magpie/stream.ts`：`response`→content、`reasoning_content`→reasoning_content、工具分片稳定 index/id、usage（未知不补 0）、finish_reason、正常 `[DONE]`；首包前上游失败→OpenAI error JSON 对应状态；已输出后错误→结构化 error chunk；取消透传 AbortSignal；移除 content-length/content-encoding。
  - `src/magpie/provider.ts`、`auth.ts`、`index.ts`：config/auth.loader/provider.models/auth.usage/chat.headers；每账号闭包持 TraeAuth、目录、fetch；同一账号一次 401/403 后强制刷新一次；不跨 PAT，输出开始后不重放。
- [x] **P3 隔离、额度与边界**
  - `test/magpie-isolation.test.mjs`：两个账号闭包的 JWT/目录/会话/错误独立；同一上游 PAT 在 DSH 与 Magpie 的上游会话派生不同；同账号同会话同模型同档位稳定，换账号/模型/档位隔离；空 sessionID 每轮随机；内部 `x-trae-magpie-session` 从上游请求删除；不记录 PAT/JWT。
  - `src/magpie/usage.ts`：用当前 PAT 查真实企业额度，映射 plan/user/windows/resetsAt/balance；未知不写 0；失败明确 error+空 windows；不把公开个人额度假作企业剩余。
  - Magpie OpenAI 错误映射：认证 401、模型不可用 403/404、额度和限流 429、传输 502、请求 400、取消遵循 signal。
- [x] **P4 收尾与验收**
  - 扩展 `.github/workflows/ci.yml`：双构建、`git diff --exit-code` 产物漂移、Magpie no-DSH 导入扫描；保持既有隐私审计与身份一致性。
  - README（DSH/Magpie 分节，Magpie 使用仓库/Git 地址、隔离数据目录与 PAT 登录、模型动态目录、限制）、CHANGELOG 0.17.0。
  - 运行 typecheck、`npm test`、双构建后 `git diff --exit-code -- lib`、隔离目录安装本地包并调用 Magpie 宿主加载，确认选中 `./server` 且不解析 DSH 依赖；清理临时测试产物（不得动基线未跟踪文件）。
  - 复核 `git diff`，只提交本次相关文件；真实 PAT 未提供则最终结论明确“自动化及隔离加载通过，真实链路待验收”。

## 验收命令

```powershell
# NODE 为上列本机 Node 20 绝对路径
& $NODE node_modules/typescript/bin/tsc -p tsconfig.json
& $NODE node_modules/esbuild/bin/esbuild --version
$env:PATH = (Split-Path $NODE) + ';' + $env:PATH
npm run build
npm test
git diff --exit-code -- lib
```

## 实施与验证记录（2026-12-23）

- **构建与类型检查**：用本机可用的 Node v24.22.3 执行 `tsc -p tsconfig.json`、`npm.cmd run build` 和 `npm.cmd run build:test`，均通过；esbuild 产物目标仍为 Node 20。`lib/index.js`、`lib/client.js`、`lib/magpie.mjs` 均由本次源码构建。
- **自动化测试**：`npm.cmd test` 在 Windows 上需要绕开 PATH 里失效的 Store `python3` 别名；仅在临时探测目录用真实 Python 3.13.12 建 `python3.exe` 硬链接，并设置 `PYTHONUTF8=1`、`PYTHONIOENCODING=utf-8`、`PYTHONHOME`。结果为 **302 tests / 302 pass / 0 fail**，含 16 个测试文件；没有为此修改既有分享测试或产品代码。首次全量的 301/302 仅暴露此环境差异。
- **发行与隐私审计**：对本次 `npm pack --ignore-scripts` 生成的 `dsh-trae-pat-pool-0.17.0.tgz` 运行 `tools/release-audit.py --tarball`，通过（10 项文件）；`--history` 通过（265 项）；`test/release_audit_test.py` 通过（9 tests）。包内容与白名单同步加入 `lib/magpie.mjs`。
- **真实 Magpie 宿主隔离加载**：把本次 tarball 解到仓库之外的临时 `target/node_modules/dsh-trae-pat-pool`（无 `node_modules` 依赖），以临时 `auth.json` 调用本机 Magpie `0.1.7137` 的 Bun 插件宿主。`init` 返回 `provides: ["trae-pat-pool"]`，实际加载文件为 `lib/magpie.mjs`，进程退出码 0、无 stderr；`providers` 返回 Provider 名 `Trae Enterprise (PAT)`、API key 登录方式、`usage: true`、20 个模型和正确的推理/图片/上下文/输出/variants 元数据。无凭据调用模型列表仍保留给定目录（20 个模型），未抛错。
- **验收边界**：临时探测目录已清理；未操作或提交基线未跟踪文件，未 push、未创建 Release。未提供真实 PAT，因此真实 Trae 上游对话、动态目录刷新成功路径、真实企业额度与真实 Magpie 账号安装未验收。
