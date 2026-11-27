# dsh-char-counter

Live character counter for the [DeepSeek Harness](https://github.com/deepseek-ai) composer. It adds two small pills to the statistics row under the message box.

**实时字数统计**：在 DeepSeek Harness 输入框下方的统计行里显示本轮与整段对话的字数。

## What it shows

| Pill | Reading |
| --- | --- |
| Live reply | `思考 30 字（33 字/秒）· 输出 15 字（17 字/秒）` — characters the latest reply has spent thinking and has output, each with its speed in characters per second |
| Conversation totals | `总思考 12,345 字 · 总输出 6,789 字` — characters thought and output across the whole session |

- Whitespace is not counted; CJK and Latin text are both counted by Unicode code point.
- Speeds are a 3-second rolling window sampled every 250 ms; they fall when the model stalls and freeze when the turn settles.
- The live pill hides before the first character and while the next reply is starting. The totals pill hides in a conversation with no content yet.
- Totals come from a host session projection over the complete durable log, so paging or context compaction never shrinks them. The live pill reads the streaming assistant text and updates per token.

## Install

From the DeepSeek Harness **Plugins** page:

1. Open **Plugins**, then **Discover** (or **Add plugin**).
2. Search for `dsh-char-counter` and install it.
3. Restart the app, then open any conversation.

Or add the package name to a profile:

```bash
dsh plugin --profile desktop add dsh-char-counter
```

Requires DeepSeek Harness `>=0.2.2-rc.5 <0.3.0-0`. Built for the Web/Desktop client (`conversation.composer.dock` slot) and the host session-projection seam.

## Notes

- The plugin is display-only: it adds no model requests and sends no data anywhere.
- Turning it off removes both pills; the totals projection is unregistered and costs nothing.
- No configuration is needed.

## License

MIT © ArchiveKey
