# 02-设计 — 给架构师/实现者

> 这一层回答“系统怎么运转”，不回答“用户想要什么”。用户愿望在
> [`../01-许愿/`](../01-许愿/README.md)。

## 阅读顺序

| 顺序 | 文档 | 内容 |
|---|---|---|
| 1 | [`PARADIGM.md`](PARADIGM.md) | WOCEP：愿望→契约→证据；角色、模块、现代模式、反模式 |
| 2 | [`MODEL.md`](MODEL.md) | 唯一字段字典：Node/Spec/Scope/Coverage/Evidence/Config/Ref |
| 3 | [`ARCHITECT-GUIDE.md`](ARCHITECT-GUIDE.md) | 5 工件、4 阶段、4 决策点、角色、检查清单 |
| 4 | [`GOVERNANCE.md`](GOVERNANCE.md) | P0/P1/P2 治理控制：CIR/机制预算/愿望覆盖/证据质量/发布阶段/信任 |
| 5 | [`GAF-ARCHITECTURE.md`](GAF-ARCHITECTURE.md) | 总架构：Ref 状态机、worktree、DSH 插件、门禁 |
| 6 | [`GAF-RUNTIME.md`](GAF-RUNTIME.md) | `update-ref` 事务、worktree/sparse、merge-tree、notes/bundle |
| 7 | [`GAF-DSH-PLUGIN.md`](GAF-DSH-PLUGIN.md) | bundle、Host 服务、工具、Hook、Client UI、Preset |
| 8 | [`MAINTAINABILITY.md`](MAINTAINABILITY.md) | 长期项目的系统不变量、能力证据、失败清理、模块边界、交付洁净 |
| 9 | [`CASE-GAMEVAULT.md`](CASE-GAMEVAULT.md) | GameVault 案例：愿望→结果、评估反馈、插件缺陷判定 |

## 一句话骨架

```text
WISH → SPEC → WORK → EVIDENCE → RELEASE
```

- WISH 由用户提供；
- SPEC 由 A1/M2 翻译；
- WORK 在 worktree 内完成；
- EVIDENCE 由 V4 独立验证；
- RELEASE 只在 `release.enabled: true` 时发生。

## 不要在这一层找什么

- 用户怎么填愿望：去 `01-许愿/`；
- 默认配置/模板：去 `../03-默认配置/`；
- CLI 命令细节：去 `../04-实现参考/CLI/`；
- 角色/排期：去 `../05-角色与计划/`。
