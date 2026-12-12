# 架构设计快照

> 这是插件仓库内的**架构与方法论快照**，与代码分开存放。
> 插件实现看 [`../src/`](../src/)；这里解释“为什么这样设计”。

## 目录

```text
architecture/
  人机协作架构设计/                     # 架构规范：WOCEP、模型、治理、运行时、角色
    02-设计/PARADIGM.md               # 面向愿望的契约-证据编程（WOCEP）
    02-设计/MAINTAINABILITY.md        # 长期维护：失败/能力/对账/模块/交付
    02-设计/CASE-GAMEVAULT.md         # 真实 ERP 案例与插件缺陷判定
    02-设计/GAF-ARCHITECTURE.md      # 总架构
    02-设计/GAF-RUNTIME.md           # refs/worktree/事务/失败清理
    02-设计/GOVERNANCE.md            # CIR/WC/WCR/EQ/MBR/DCR/EC/FR/DC/RI
    03-默认配置/                      # 默认档、AGENTS、gaf.*、模板
    04-实现参考/                      # CLI/Schema/示例
    05-角色与计划/                    # CHARTER/ROLES/PLAN
  人机架构设计-DSH预设模式插件开发计划/  # 20 批执行计划 + WP16/WP17
    00-计划总览.md
    02-工作分解结构.md
    08-测试与验收.md
    13-架构需求覆盖矩阵.md
    14-可维护性接管.md
    15-愿望编程工程化.md
```

## 阅读顺序

1. [`PARADIGM.md`](人机协作架构设计/02-设计/PARADIGM.md)：先理解 WOCEP 和“愿望编程”；
2. [`GAF-ARCHITECTURE.md`](人机协作架构设计/02-设计/GAF-ARCHITECTURE.md)：再看整体架构；
3. [`GAF-RUNTIME.md`](人机协作架构设计/02-设计/GAF-RUNTIME.md)：refs/worktree/事务/失败路径；
4. [`GOVERNANCE.md`](人机协作架构设计/02-设计/GOVERNANCE.md)：门禁与控制；
5. [`MAINTAINABILITY.md`](人机协作架构设计/02-设计/MAINTAINABILITY.md)：长期项目怎么不腐烂；
6. [`CASE-GAMEVAULT.md`](人机协作架构设计/02-设计/CASE-GAMEVAULT.md)：真实案例；
7. [`15-愿望编程工程化.md`](人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md)：怎么落地。

## 快照与同步

- 工作区作者目录仍是编辑源：
  - `../人机协作架构设计/`
  - `../人机架构设计-DSH预设模式插件开发计划/`
- 仓库内 `architecture/` 是随插件版本化的自包含快照；
- 两份目录各自带 `MANIFEST.md`（文件哈希）；修改后需重新生成；
- 同步命令（从工作区根执行）：

```sh
rsync -a --exclude='.DS_Store' 人机协作架构设计/ dsh-git-federation/architecture/人机协作架构设计/
rsync -a --exclude='.DS_Store' 人机架构设计-DSH预设模式插件开发计划/ dsh-git-federation/architecture/人机架构设计-DSH预设模式插件开发计划/
cd dsh-git-federation && git add architecture
```

> 注意：`architecture/` 里是**文档快照**，不是插件运行时代码；安装 bundle 不需要它。
> 如果文档与 `src/` 冲突，以代码/测试和 `docs/` 实现说明为准，并提 CCR 修文档。

## 与插件文档的关系

- 插件 README 是“人类语气”的愿景 + 手册入口；
- 插件 `docs/` 是实现/验收/边界；
- `architecture/` 是方法论、架构、计划与真实案例；
- 三者不一致时，先记录 CCR，再更新，不静默漂移。

快照日期：2026-12-12。
