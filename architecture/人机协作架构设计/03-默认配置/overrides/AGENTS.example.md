# AGENTS.md — <项目名> 工程宪法（GAF 0.1.1-alpha.0）

> 复制到项目根；所有 Agent 只读。`<...>` 替换为项目实际内容。
> 本文件只能加严 V0.1 floor，不能关闭证据/CAS/隔离/不自批。

## 1. 目标与非目标

### 目标
- <一句话产品目标>
- <关键用户/业务结果>

### 非目标
- <明确不做什么，防止范围膨胀>

## 2. 绝对禁止

- 禁止修改 `refs/dsh/**`（除受控服务）；
- 禁止修改父/子/兄弟节点 spec 或 worktree；
- 禁止 shell/字符串拼接命令；只用 `runCli(commandId)`；
- 禁止 `git merge/reset/clean/checkout/rebase`、`worktree remove --force`；
- 禁止自批、自验；高风险由 V4 独立验证；
- 禁止兼容层/旧 preset/旧 profile/schema；
- 禁止把密钥、token、个人数据写入仓库/日志/证据。

## 3. 质量底线

- 每个改动必须有测试/证据；
- 契约（public）必须有契约测试；
- <安全/性能/无障碍/数据> 按 `gaf.policy.yaml` 执行；
- 失败先写根因诊断，再改代码。

## 4. 角色与边界

- A1：架构/generation/公地批准/发布；
- M2：节点/worktree/实现/子节点；
- C2：公地 refs；
- I3：单 worktree/单工作单元；
- V4：G6/G7 独立验证。

## 5. 报告

- 区分“已验证/未验证”；
- 给命令、环境、输入、输出、哈希；
- 失败给可复现步骤与责任节点。

## 6. 升级

无法解析 node/ref/generation、scope 越界、CAS 持续失败、证据不可复现、需要兼容才能继续 →
停止并上报 A1。
