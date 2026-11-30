# dsh-voice-space

[![DSH Market](https://raw.githubusercontent.com/2BingLing/dsh-market/master/assets/readme/badge-listed-en.svg)](https://dsh.market/)

Space-to-talk for the DeepSeek Harness composer — the same gesture Doubao uses.

Hold the space bar in the chat input, talk, let go: the take stops, gets transcribed, and the text lands in your draft. A short tap is still an ordinary space, so typing is unaffected.

## What it does

- **Hold space ≥ 260 ms** — starts the microphone immediately; releasing the key stops the take and inserts the transcript into the current draft.
- **Tap space** — a normal space, exactly as before.
- **Space while an IME is composing** — left entirely to the IME, never intercepted.

The plugin does not record or transcribe anything itself. It maps the space bar onto the microphone and stop buttons that the official voice-input bundle already renders, so microphone selection, language, model preparation state and error messages all stay with the official implementation.

## Requirements

- DeepSeek Harness with the official voice-input bundle enabled:
  `@deepseek-ai/dsh-experimental-voice-input-bundle` (experimental voice input, plus a speech-to-text provider such as the local SenseVoice one).
- The speech model must be downloaded and prepared once in **Settings → Voice input**, the same as when using the microphone by hand.

## Install

From the market panel: search `dsh-voice-space` and install, then restart DeepSeek Harness.

Manual install (profile layer):

```bash
git clone https://github.com/mbcc5732/dsh-voice-space
```

Add to `~/.dsh/profiles/desktop/package.json`:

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

Then `pnpm install` inside the profile directory and restart the app. The bundle registration is what makes it load; the dependency alone is not enough.

## Tuning

| Knob | Default | Meaning |
| --- | --- | --- |
| `HOLD_MS` | `260` | How long space must be held before a press becomes a take. Raise it if fast typing sometimes triggers recording; lower it for a snappier feel. |
| `STOP_WAIT_MS` | `6000` | How long to wait for the stop button after the key is released (first run can be slow while the microphone permission prompt settles). |

Both live at the top of `client.js`.

Buttons are located by their localized `aria-label` (`开始录音` / `听写` / `Start recording` / `Dictate` and `停止并识别` / `Stop and transcribe`). If you run the app in another language, add the matching strings to `START_LABELS` / `STOP_LABELS` — otherwise the space bar is deliberately left alone.

## Notes

- **Flickering mouse pointer while holding space** — that is Windows' own "Hide pointer while typing" option (it hides the cursor after roughly a second of continuous key presses), not this plugin. Turn it off in Settings → Bluetooth & other devices → Mouse → Additional mouse options → Pointer options.
- The plugin never touches `app.asar`, so app updates cannot overwrite it. Uninstall by removing the dependency and the bundle name from the profile `package.json`, then `pnpm install`.

## License

MIT
