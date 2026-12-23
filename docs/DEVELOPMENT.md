# 开发说明

面向维护者与贡献者。普通用户请先看 [README](../README.md)。

## 常用命令

```sh
pnpm install
pnpm typecheck
pnpm run build      # 产出 lib/index.js + lib/client.js + lib/magpie.mjs
pnpm run build:test # 产出测试入口 lib/testing.mjs
pnpm test           # 单测；无 python3 的环境中 ZIP 校验用例会跳过
```

构建产物必须随源码提交；CI 会检查 bundle id、settings namespace 和浏览器端 namespace 一致。

## 发布检查

在项目根目录运行下列命令。仓库使用 Python 3 标准库扫描，检查结果只显示文件位置和规则类型。每次发布请保留同一份通过检查的安装包，计算其 SHA-256，并将二者上传到对应版本的 GitHub Release。

```sh
python3 tools/release-audit.py --staged
python3 tools/release-audit.py --history
npm pack --ignore-scripts
python3 tools/release-audit.py --tarball dsh-trae-pat-pool-0.17.0.tgz
```

仓库截图发布前由维护者复核可见文字。真实账号测试使用本机 DSH 凭据库，测试用例使用虚构账号和离线响应。

## 社区市场同步

`dsh-market` 读取社区收录仓库的固定 `tarball`，发布新 Tag/Release 不会自动替换该链接。每次上传正式 Release 安装包及 SHA-256 后，使用 Node 20+ 和已登录的 GitHub CLI 执行：

```sh
gh auth status
npm run market:sync                 # 默认核验和预览，无远端写入
npm run market:sync -- --apply      # 创建或复用收录更新 PR
```

默认版本取本地 `package.json`；同步其他已发布稳定版可加 `--version 0.17.0`。命令校验目标 Release、标签清单和已上传的同名安装附件，只替换 `data/plugins/Luckyre__dsh-trae-pat-pool.yml` 的 `tarball`，保留描述和其他条目。每个版本使用固定 fork 分支；重复执行返回已有 PR，已收录时不再写入。缺少 fork 时会创建，GitHub 尚未准备好分支则报错，稍后重跑即可。

预发行、草稿、降级、版本不符、关闭的旧 PR、分支中有无关文件或条目被人工修改时会停止，不强推覆盖。GitHub API 失败返回非零退出码。成功提交 PR 不代表市场已刷新：还需收录仓库维护者合并，随后目录构建和镜像同步。

不使用 `latest/download/带版本号文件名.tgz`，避免下一次发布后文件名不匹配；固定标签也便于目录核实版本。同步命令使用本机 gh 登录，无需新增 CI 跨仓库密钥，不自动合并 PR。

## 源码结构

- `src/index.ts`：宿主注册、配置、连接路由与凭据事件。
- `src/adapter.ts`：请求、故障转移、逐请求归属与流生命周期。
- `src/trae/pool.ts`：号池成员、冷却和失败记录。
- `src/trae/pool-view.ts`：只读状态投影、逐账号验证证据与安全身份。
- `src/trae/request-usage.ts`：按会话与请求记录实际账号，处理并发与迟到完成。
- `src/trae/quota.ts`：逐席位额度与按凭据版本隔离的缓存。
- `src/trae/{auth,catalog,catalog-source,protocol,wire,schema,errors,events}.ts`：无宿主运行时依赖的共享认证、目录、协议与转换核心。
- `src/magpie/`：Magpie 独立入口、每账号闭包、OpenAI 请求/流转换、模型目录与额度映射。
- `client/client.js`：Trae 设置页、号池概览、账号卡片和对话栏徽标。

## 测试重点

- 凭据写入是显式操作；PAT 保存、验证成功、验证失败和网络暂不可用分别反馈。
- 旧写入、旧验证和页面卸载后的结果不能覆盖新输入或新凭据状态。
- 并发会话分别记录实际账号；旧请求失败不能污染替换后的 PAT。
- 同一 seatId 换 PAT 后，历史请求保持当时身份，额度按不透明凭据版本隔离。
- 状态读取不推进轮转、不触发聊天；验证不发聊天、不消耗生成额度。
- 旧单 PAT、故障转移、轮转和既有分享/目录/图片兼容策略保持通过。

本机受限沙箱下的测试命令与覆盖缺口见 [验证记录](superpowers/specs/2026-11-28-pat-pool-ui-verification.md)。该记录说明平台限制，不代表普通 CI 需要同样处理。
