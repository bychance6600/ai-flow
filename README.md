# ai-flow

> **把「一个人拍板、AI 干活」做成可复用的开发流程。**
> S0–S7：立项 → 拟卡 → 实现 → 门禁 → 外部审查 → 合并 → 真机 → 发版。
> 人只出现两次（拍板、放行），中间全自动；每一步都有文件、有证据、可复跑。

![S0–S7](docs/flow.svg)

> 状态：0.1.0 骨架 ｜ 零依赖（Node ≥ 20）｜ BUSL 1.1

> 文章：[《我一个人用 AI 维护项目，整个流程里人只出现两次》](docs/文章-一个人用AI维护项目.md) · [English](docs/文章-en.md)

## 为什么做这个

现在的 AI 编码工具大多在解决「**写得更快**」；我们在解决「**谁负责、怎么证明它是对的、出了事怎么回滚**」。

- 卡片即契约：每件事先写成卡（改哪些文件 / 怎么验收 / 风险等级 / 禁止事项 / 审哪里）；
- 门禁即证据：测试、回放、零依赖、改动预算，四项全绿才进审查；
- 审查即对话：把卡 + 门禁 + diff 打包成纯文本，交给**另一个模型**审（跨厂商，防自审偏见）；
- BLOCK 必须可复跑：审查说「有问题」必须附一条能跑的命令，跑不通就降级；
- 人只拍两次板：立项方向（拍板）、合并上线（放行），中间不盯着；
- 全程可审计：状态机 + 台账 + 审查票 + 放行批，都是文件，可回滚。

## 快速开始

```bash
# 在任意仓库里初始化
npx ai-flow init

# 建一张卡
npx ai-flow new core-001 --title "修复登录态过期不跳转" --level L2

# 跑门禁（测试/回放/零依赖/改动预算）
npx ai-flow gate core-001

# 生成审查包；配好外部模型就自动出票
npx ai-flow review core-001

# L3 先放行
npx ai-flow approve core-001 --who 我

# 合并（默认 dry-run）
npx ai-flow merge core-001 --yes

# 看状态
npx ai-flow status
```

## 协作者也能用

```bash
# 认领一张卡（已被别人认领会拒绝）
npx ai-flow claim core-002 --who 兔子
# 自己的分支上实现、跑门禁、提 PR；合并权在 owner
```

共用卡池、领卡去重、PR 制、审查自费——细节见 [docs/流程.md](docs/流程.md)「协作者」节。

## 跑一遍 demo

```bash
node demo/run.mjs
```

会在临时目录里跑完一张卡：init → new → 实现 → gate → review → 票（人话）→ merge → status，全程打印。

## 和现有工具的差别

| 工具 | 解决什么 | 不解决什么 |
|---|---|---|
| GitHub Spec Kit | 规格 → 计划 → 任务 → 实现 | 门禁证据、审查复跑、放行台账 |
| iterion / Claw Orchestrator | 多 agent 编排、状态持久化 | 卡片契约、外部审查、人的双触点 |
| CodeRabbit / Greptile | PR 代码审查 | 流程分级、实现前门禁、发版闸 |
| **ai-flow** | **流程契约 + 证据门禁 + 跨模型审查 + 双触点** | 具体的代码生成（交给你的 agent） |

## 目录

```
bin/flow.mjs      CLI（zero-dep）
docs/流程.md      S0–S7 完整定义（可替换成你自己的）
templates/        卡片 / 审查票 / 放行批 / 台账模板
lib/              状态机、门禁、喂包、合并
test/             node:test
```

## 许可

**BUSL 1.1**（Business Source License）——个人、组织内部、研究、教育、给本仓库提 PR：免费。
**不能**拿本项目直接做「同类产品/服务」去卖（含托管服务）。
**2030-12-12 起自动转为 MIT License**（之后随便用）。

流程文档（`docs/流程.md`）采用 CC BY 4.0，欢迎改成你自己的版本。
