# dsh-preset-rea

只为一个会话预设服务：声明 agent preset `rea`，把 REA 的 MCP 服务挂进这个预设，其他预设和会话看不到这些工具。

## 它做什么

- 在 profile 里插入一行 `preset-rea`（`@deepseek-ai/dsh-agent-preset`），插件列表逐项复制自本机当前使用的 `claude-code` 预设，末尾追加一个 `@deepseek-ai/dsh-mcp-client` 行，连接 `rea mcp`（stdio）。
- 宿主的 `cordis.patch.yml` 里那条 `rea-mcp` 保持停用，所以 REA 的 274 个工具只存在于选了 `rea` 预设的会话。
- MCP 子进程的环境变量沿用本机引擎：`JAVA_HOME`（JDK 25）、`GHIDRA_INSTALL_DIR`（Ghidra 12.2）、`REA_JADX_MCP_JAR`、`REA_KUNA_COMMAND`（Kuna 1.1000）。

## 前置

- `dsh-claude-preset`：预设第一行 `claude-code-prompt` 用它，profile 里没装这个包时预设激活会失败。
- REA CLI 7.0.0 及以上，以及上面四个环境变量指向的引擎。
- DSH 0.2.2-rc.5 或 0.3.0-rc.2。

## 安装

```bash
# 推荐：插件管理器安装（会做包安装与 bundle 选择）
#   plugin_manager action=install_bundle target=$PWD/dsh-preset-rea
# 或者手工链接进 profile
dsh plugin --profile web add "link:$PWD/dsh-preset-rea"
```

装完后新开一轮会话，在新建会话页面的预设芯片里选 **Claude Code + REA**。预设选择只在首轮之前生效，跑过一轮就不能换。

## 行为说明（实测）

DSH 的 preset registry 在注册每个 preset 时就会挂载它的全部子插件（`dsh-agent-preset-registry/src/index.ts` 的 `register` → `activate`），不是等会话选中才挂载。所以：

- web 服务运行期间会常驻一个 `rea mcp` 子进程，即使没有任何会话选了这个预设。实测：装完 bundle 触发 profile 热重载后，`dsh web` 进程立刻派生了该子进程。
- 工具注册在该 preset 自己的作用域里：别的预设、别的会话的工具列表不受影响。
- 不希望常驻时，在 设置 → 插件 里禁用本 bundle，preset 会从名单里消失。

## 维护

`cordis.patch.yml` 的插件列表是 `~/.dsh/profiles/web/cordis.patch.yml` 中 `preset-claude-code` 整段的复制。`claude-code` 预设因升级 DSH 或 `dsh-claude-preset` 发生变化后，需要重新抄一遍，否则新插件不会出现在 `rea` 预设里：

```bash
dsh --profile web --dump-config | sed -n '/preset-claude-code/,/^# ==/p'
```

## 验证

```bash
node tool/check-bundles.mjs dsh-preset-rea          # bundle 契约
# 装上后：插件列表里 preset-rea 为 active，且 web 进程下出现 rea mcp 子进程
```

已验证：bundle 契约通过；`plugin_manager list_plugins` 中 `preset-rea` 为 `active`；profile 热重载后 web 进程派生了 `rea mcp`。
未验证：在 GUI 新建会话选中该预设后，工具列表里实际出现 REA 的 274 个工具；会话首轮后预设冻结的表现。
