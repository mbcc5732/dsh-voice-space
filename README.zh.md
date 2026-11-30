# dsh-voice-space

[![DSH Market](https://raw.githubusercontent.com/2BingLing/dsh-market/master/assets/readme/badge-listed-zh.svg)](https://dsh.market/)

给 DeepSeek Harness 的会话输入框加上「空格键说话」，交互对齐豆包：

- **按住空格 ≥ 260ms**：直接开始录音，说话，**松开空格自动停止**并识别，文字写进当前草稿。
- **短按空格**：仍然是普通空格，打字不受影响。
- 中文输入法正在选词时按空格，完全交给输入法，不拦截。

## 安装

市场面板里搜 `dsh-voice-space` 安装，然后重启 DeepSeek Harness。

手动安装（profile 层）：

```bash
git clone https://github.com/mbcc5732/dsh-voice-space
```

在 `~/.dsh/profiles/desktop/package.json` 里加：

```json
{
  "dependencies": {
    "@local/dsh-voice-space": "link:C:/path/to/dsh-voice-space"
  },
  "dsh": {
    "profile": {
      "bundles": ["@local/dsh-voice-space"]
    }
  }
}
```

然后在 profile 目录执行 `pnpm install`，重启应用。真正让它加载的是 bundle 注册，只加依赖不够。

## 前提

官方「语音输入」Bundle（`@deepseek-ai/dsh-experimental-voice-input-bundle`）已启用，且模型已在设置里「下载并准备」。本插件不自己录音、不自己识别，只把空格键映射到官方那个麦克风按钮和停止按钮，所以麦克风选择、识别语言、准备状态、失败提示都沿用官方实现。

## 为什么是插件而不是改安装包

`app.asar` 里的官方语音插件没有快捷键，而且改 `app.asar` 每次 DSH 升级都会被覆盖。本插件是 profile 层的本地插件，升级不受影响，卸载只需从 profile 的 `package.json` 去掉依赖和 bundle 名称。

## 结构

- `client.js`：浏览器端全部逻辑（`window.__ModuleLoader__.load`）。挂在 `conversation.input.left` 槽位上，只为了拿到 `inputActions` 以便短按时插入空格；自己渲染 0 像素。
- `index.js`：Host 端留空。
- `cordis.patch.yml`：`insert` 一条 `dsh-voice-space`。

## 调整

- 长按阈值：`client.js` 里的 `HOLD_MS`（默认 260 毫秒）。打字偶尔误触发就调大，想更灵敏就调小。
- 松开后等待录音就绪的上限：`STOP_WAIT_MS`（默认 6 秒，首次授权麦克风时会慢）。
- 按钮识别：`START_LABELS` / `STOP_LABELS` 是按官方语言包文案匹配的，默认给了中英文；换别的界面语言需要在这里补对应文案，否则不会拦截空格。

## 已知现象

长按空格时鼠标指针一闪一闪，那是 Windows 自带的「在我键入时隐藏指针」在起作用（持续按键约 1 秒后系统会藏起指针），与本插件无关。关掉它即可：设置 → 蓝牙和其他设备 → 鼠标 → 其他鼠标选项 → 指针选项。

## License

MIT
