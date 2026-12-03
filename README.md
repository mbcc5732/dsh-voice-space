# dsh-voice-space

[![DSH Market](./assets/badge-listed-zh.svg)](https://dsh.market/)
[![npm](https://img.shields.io/npm/v/dsh-voice-space?label=npm&color=2f66ff)](https://www.npmjs.com/package/dsh-voice-space)

在 DeepSeek Harness 的会话输入框里**按住空格说话，松开自动停止并把文字写进草稿**——和豆包同一种手感。短按空格仍然是普通空格，打字完全不受影响。

## 你可能在搜

按住说话 · 空格键语音 · 语音输入快捷键 · 语音转文字 · 听写 · push-to-talk · hold to talk · 豆包同款语音 · 键盘语音输入 · 说话代替打字 · ASR / 语音识别 · SenseVoice 中文识别 · DSH 语音插件 · DeepSeek Harness 语音输入

## 它做什么

![按住空格后输入框里出现的录音栏：左侧是取消，中间波形，右侧是停止并识别](./assets/recording.png)

（截图是实际界面：Windows 上的 DSH 0.2.2，按住空格后输入框直接换成录音栏，说话结束松开空格即可。）

- **按住空格 ≥ 260ms**：立刻开始录音，说完松开，自动停止并识别，文字落在光标处。
- **短按空格**：普通空格，和以前一模一样。
- **输入法选词时按空格**：完全交给输入法，不抢键。
- 长按期间系统的自动重复会被吞掉，草稿里不会堆出一串空格。
- **说话中按 Esc**：取消这一次录音，不插入、不发出去；刚触发就松手（录音不足 400ms）也会自动取消，不会去识别一段空音频。
- **麦克风图标染成品牌蓝**：一眼就能认出哪个按钮是“按住空格说话”，按钮重渲染或切换会话后自动补上。
- **悬停提示**：鼠标停在麦克风上会浮出「按住空格开始说话 · 松开自动识别」，免去猜键。同一时刻只显示一条提示，官方自带的「听写」气泡会被临时收起，不会叠在一起。
- **换图标**：右键麦克风弹出选择面板，内置官方默认、声波、对话气泡、扩音、录音红点、星芒六种，选中即刻生效，重启后仍记得。

本插件**不录音、不识别**，只是把空格键映射到官方语音输入 Bundle 已经画好的麦克风按钮与停止按钮。所以麦克风设备、识别语言、模型准备状态、失败提示，全部沿用官方实现——官方那边能用的配置，这里一样生效。

## 安装

**市场面板**：搜 `dsh-voice-space` 安装，重启应用。

**npm**（已发布到 npm，`dsh-voice-space@1.1.0`）:

```bash
npm i dsh-voice-space
```

然后在 `~/.dsh/profiles/desktop/package.json` 里注册 bundle：

```json
{
  "dependencies": { "dsh-voice-space": "^1.1.0" },
  "dsh": { "profile": { "bundles": ["dsh-voice-space"] } }
}
```

在 profile 目录执行 `pnpm install`，重启。

**手动（从仓库 link，改了源码会即时生效）**：

```bash
git clone https://github.com/mbcc5732/dsh-voice-space
```

在 `~/.dsh/profiles/desktop/package.json` 中加依赖与 bundle：

```json
{
  "dependencies": {
    "dsh-voice-space": "link:C:/path/to/dsh-voice-space"
  },
  "dsh": {
    "profile": {
      "bundles": ["dsh-voice-space"]
    }
  }
}
```

在 profile 目录执行 `pnpm install`，重启。**真正让它加载的是 bundle 注册**，只加依赖不够。

## 前提

官方语音输入 Bundle（`@deepseek-ai/dsh-experimental-voice-input-bundle`）已启用，识别模型已在设置里下载并准备完成——平时能用麦克风按钮说话，这个插件就一定能用。

## 调参

| 参数 | 默认 | 作用 |
| --- | --- | --- |
| `HOLD_MS` | `260` | 按多久算"长按"。打字偶尔误触发就调大，想更灵敏就调小。 |
| `MIN_TAKE_MS` | `400` | 录音短于这个时长直接取消，避免识别空音频。 |
| `STOP_WAIT_MS` | `6000` | 松手后等录音就绪的上限，首次授权麦克风时会慢。 |

都在 `client.js` 顶部。按钮靠界面语言文案定位（`开始录音` / `听写` / `Start recording` / `Dictate`，`停止并识别` / `Stop and transcribe`），换别的界面语言需要补 `START_LABELS` / `STOP_LABELS`，否则空格不会被拦截。

## 常见问题

**按住空格不录音？** 先确认输入框有焦点、光标在会话框里，且官方语音输入 Bundle 的模型是"已准备"状态；再看 `HOLD_MS` 是否被改得过大。

**长按空格时鼠标指针一闪一闪？** 那是 Windows 自带的「在我键入时隐藏指针」——持续按键约一秒后系统会藏起指针。关掉它：设置 → 蓝牙和其他设备 → 鼠标 → 其他鼠标选项 → 指针选项。

**音频会被上传吗？** 本插件只负责按键，不接触音频。识别由官方语音 provider 完成：选本地 SenseVoice 时全程在本机，选云端 provider 时音频发给该服务，与本插件无关。

**支持 macOS / Linux 吗？** 逻辑是 DOM 层的，不依赖 Windows；已在 Windows 上实测，其他平台没测过，用起来当"可以试"。

**换了界面语言还能用吗？** 能。首次成功找到麦克风按钮时会把图标形状记下来，之后即使按钮文案变了，也按图标去匹配，而不是猜位置——所以不会误点到旁边的发送键。

**为什么是插件而不是改安装包？** 改 `app.asar` 每次升级都会被覆盖。插件在 profile 层，升级不受影响；卸载就是从 `package.json` 去掉那两处再 `pnpm install`。

**版本要求？** 插件随 DSH `0.2.2-rc.5` 实测（官方语音输入 Bundle 从这一代起可用），`package.json` 里已声明 `engines.dsh`。

**怎么排查"按了没反应"？** 诊断日志默认关闭。在应用控制台执行 `localStorage.setItem('dsh-voice-space:debug', '1')` 后重启，日志会写到系统临时目录的 `dsh-voice-space.log`，能看到每一次判定的原因（焦点不在输入框 / 没找到麦克风按钮 / 长按触发 / 取消）；排查完执行 `localStorage.removeItem('dsh-voice-space:debug')` 关掉。

<details>
<summary>English</summary>

# dsh-voice-space

Space-to-talk for the DeepSeek Harness composer — the same gesture Doubao uses. Hold the space bar in the chat input, talk, let go: the take stops, gets transcribed, and the text lands in your draft. A short tap is still an ordinary space.

Keywords: hold to talk, push-to-talk, spacebar voice input, voice typing, dictation, speech to text, hotkey, SenseVoice, DSH voice plugin, DeepSeek Harness.

## What it does

- **Hold space ≥ 260 ms** — starts the microphone immediately; releasing stops the take and inserts the transcript at the caret.
- **Tap space** — a normal space, exactly as before.
- **Space while an IME is composing** — left to the IME, never intercepted.
- Auto-repeat while holding is swallowed, so no runs of spaces appear in the draft.
- **Escape while talking** — cancels the take. A take shorter than 400 ms is cancelled too, instead of paying for a transcript of silence.
- **Blue microphone** — the trigger is tinted with the brand blue so the space-to-talk button is obvious at a glance; the tint is re-applied after re-renders.
- **Hover hint** — pointing at the microphone pops a small tooltip: “hold space to talk, release to transcribe”. Only one bubble shows at a time: the built-in “听写” tooltip is temporarily hidden so the two never stack.
- **Change the icon** — right-click the microphone to pick from six glyphs (official mic, waveform, chat bubble, speaker, record dot, spark). The choice applies instantly and is remembered across restarts.

The plugin does not record or transcribe anything itself. It maps the space bar onto the microphone and stop buttons the official voice-input bundle already renders, so microphone selection, language, model preparation state and error messages stay with the official implementation.

## Install

From the market panel: search `dsh-voice-space`, install, restart DeepSeek Harness.

From npm (published as `dsh-voice-space@1.1.0`):

```bash
npm i dsh-voice-space
```

```json
{
  "dependencies": { "dsh-voice-space": "^1.1.0" },
  "dsh": { "profile": { "bundles": ["dsh-voice-space"] } }
}
```

Manual (profile layer, link a clone so edits take effect immediately):

```bash
git clone https://github.com/mbcc5732/dsh-voice-space
```

```json
{
  "dependencies": { "dsh-voice-space": "link:C:/path/to/dsh-voice-space" },
  "dsh": { "profile": { "bundles": ["dsh-voice-space"] } }
}
```

Then `pnpm install` inside the profile directory and restart the app. The bundle registration is what makes it load; the dependency alone is not enough.

## Requirements

DeepSeek Harness with `@deepseek-ai/dsh-experimental-voice-input-bundle` enabled and its speech model downloaded and prepared once in Settings → Voice input.

## Tuning

| Knob | Default | Meaning |
| --- | --- | --- |
| `HOLD_MS` | `260` | How long space must be held before a press becomes a take. |
| `MIN_TAKE_MS` | `400` | Takes shorter than this are cancelled instead of transcribed. |
| `STOP_WAIT_MS` | `6000` | How long to wait for the stop button after release. |

Both live at the top of `client.js`. Buttons are located by localized `aria-label`; other UI languages need matching strings in `START_LABELS` / `STOP_LABELS`.

## FAQ

- **Holding space does nothing** — check focus is in the composer and the official model shows as prepared.
- **Flickering pointer while holding space** — that is Windows' "Hide pointer while typing" (Settings → Bluetooth & other devices → Mouse → Additional mouse options → Pointer options), not this plugin.
- **Is audio uploaded?** This plugin never touches audio. Transcription is done by the official provider: local SenseVoice stays on the machine, a cloud provider sends audio to that service.
- **macOS / Linux?** The logic is plain DOM and platform-agnostic; tested on Windows only.
- **Other UI languages?** The first lookup fingerprints the button icon, so the space bar keeps working even when the aria-label changes — and it can never hit the send button instead.
- **Why a plugin instead of patching `app.asar`?** A patch is overwritten on every update. This lives in the profile layer; uninstall by removing the dependency and bundle name, then `pnpm install`.

## License

MIT

</details>

## License

MIT © 2026 34394
