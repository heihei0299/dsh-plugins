# SmartUI v1 协议

`render_smart_ui` 接收 `{ document: SmartUIDocument }`。Host 在执行体再次做严格结构及资源校验；Client 从 metadata 读取时独立重复验证，不信任模型结果或旧数据。

## 文档

```ts
{
  schemaVersion: 1,
  title?: string,
  summary: string,     // 1–1000 字符的可读降级摘要
  blocks: SmartUIBlock[]
}
```

整体最多 65536 UTF-8 字节、20 个 block。所有字符串是普通文本。ID 以字母开头，只含 ASCII 字母、数字、下划线、短横线，最多 64 字符，不允许保留属性名。block ID 在文档内唯一；字段、列、系列 ID 在各自 block 内唯一。未知字段与类型直接拒绝，不静默忽略。

## 五类 block

所有 block 均有 `id`、`type` 和可选 `title`。

- `card`：`body: string`，可选 `value: string`、`caption: string`。正文最多 8000 字符。
- `table`：`columns: {id,label}[]`，`rows: (string|number|boolean|null)[][]`。1–12 列，0–200 行；每行严格匹配列数。单元格字符串最多 2000 字符。排序只在 Client 发生，不修改日志；复制当前排序下的 TSV 文本。
- `chart`：`chartType: 'bar'|'line'`，`series: {id,label,points:{label,value}[]}[]`。1–4 系列，共不超过 500 点；各系列的类别标签唯一、数量及顺序一致。提供 SVG 图和完整数据表。
- `form`：`actionId: string`，`fields: {id,label,type,required?,placeholder?,options?,min?,max?}[]`。1–20 个字段，type 为 `text`、`textarea`、`number`、`select`、`checkbox`。只有 select 可带且必须带 options；只有 number 可带 min/max。必填 checkbox 表示必须勾选。字段文本最多 8000 字符。
- `choices`：`actionId: string`，`options:{value,label}[]`，可选 `multiple:boolean`。1–30 个选项，value 唯一；默认单选。

所有数值必须有限且在 `[-1e12, 1e12]` 内。标签/标题最多 160 字符。结构深度、节点数、循环、访问器、非 JSON 对象和稀疏数组均受边界检查。

## 记录与恢复

Host `execute` 返回经过验证的 canonical JSON；`output.render` 生成摘要，`output.presentationMeta` 生成：

```json
{ "smartui": { "schemaVersion": 1, "summary": "…", "blocks": [] } }
```

示意中的空 blocks 不是有效文档。**完整 canonical 返回值并不会自动作为完整 JSON 入日志**；metadata 才是组件重放依赖的数据。使用标准 `tool/result` / 嵌套工具结果，插件不新增 Session 事件、不重新配对调用、不重建时间线。

Client 只占用 `tool.call.toolview` 的 `render_smart_ui` key。preparing/start 只显示状态；失败或取消不渲染可交互结果。未知 schema 版本或无效 metadata 回退为原始工具文本与诊断，不尝试执行或猜测其他协议。

## 用户动作

表单或选项先在内部构造并校验动作对象（仅用于验证来源、字段及选项，不把此 JSON 直接写进用户草稿）：

```json
{
  "schemaVersion": 1,
  "sourceCallId": "宿主提供的工具调用 ID",
  "blockId": "requirements",
  "actionId": "collect_requirements",
  "values": { "project": "示例项目" }
}
```

内部动作和最终回复各自最大 16384 UTF-8 字节。表单只接受声明字段；选项只接受声明值；空、重复、多选冒充单选均拒绝。actionId 是数据标识，不是命令或 RPC 地址。

随后根据当前语言格式化可读回复：选项使用可见 label 而非机器 value，表单使用字段名称、可见选项及本地化的是/否。举例：

```text
关于「五类组件是否显示正常？」，我选择：卡片、表格、图表、表单、选项都正常。
```

内部 callId、actionId 和 schemaVersion 不直接暴露在草稿中。原始文档及来源仍保留在标准工具记录；自然语言回复不额外写入一套隐藏事件或动作数据库，不承诺精确的机器关联或幂等执行。

调用 `inputActions.captureInsertion()` 获取当前会话选区与 revision。只有折叠选区、普通消息模式且编辑器接受该 revision 时，才用 `insertText()` 插入。非空选区拒绝，不调用 `setDraft()` 或 `submit()`；不虚构“追加到末尾”的 API。每次插入都由用户明确点击发起，无自动重发或自动执行。

未提交选择、表单、展开和排序为局部状态，卸载/刷新可能重置。用户填写内容正常发送后，才通过 DSH 原生消息成为模型可见、可持久化的会话输入。
