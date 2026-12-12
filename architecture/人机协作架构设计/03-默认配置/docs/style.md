# 代码 / UI / 文档风格（许愿式默认）

> 默认：原生 ESM、无框架、无打包器、本地优先。
> 只有 lint/gate 能强制；review 只是建议。

## 1. 代码

| 规则 | 强制方式 | 说明 |
|---|---|---|
| 原生 ESM，显式 `.js` | gate G4 | 禁止 require/CJS |
| 无 Node 内置模块 | gate G4 | 浏览器运行 |
| 命名 camelCase/PascalCase | lint | <...> |
| 禁止深导入 | gate G4 | 只从 public/index |
| 错误码大写+模块前缀 | gate G4 | `<MODULE>_<ERROR>` |
| 函数 <= 50 行 | review | 超出需说明 |

## 2. UI

| 规则 | 强制方式 | 说明 |
|---|---|---|
| 语义化标签 | a11y scan | button/a/form/label |
| 键盘可达 | a11y scan | 所有交互 |
| 可见焦点 | a11y scan | 不得移除 outline 无替代 |
| 对比度 AA | a11y scan | 文本 4.5:1 |
| 可访问名称 | a11y scan | aria-label/label |
| 尊重 reduced-motion | a11y scan | 动画 |
| 设计令牌 | lint | 禁止硬编码颜色/间距 |

## 3. 文档

| 规则 | 强制方式 | 说明 |
|---|---|---|
| public 有示例 | review | spec/README |
| 变更写 CHANGELOG | gate G7 | 发布前 |
| 术语用 glossary | review | 不造同义词 |
| 用户文档用人话 | review | 不写内部实现 |
