/**
 * Host half: registers the `charStats` session projection, a pure fold over the
 * complete durable log that totals reasoning and output characters for the
 * whole conversation. The projection seam replays the log and delivers the
 * value to every client, so paging or compaction cannot change it. The Client
 * module reads it through `useProjection('charStats')`.
 */

export const inject = ['sessionProjections'];

function countChars(text) {
  let n = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) n += 1;
  }
  return n;
}

function charsOfMessage(message) {
  let thinking = 0;
  let output = 0;
  const content = message && Array.isArray(message.content) ? message.content : [];
  for (const block of content) {
    if (!block || typeof block.text !== 'string') continue;
    if (block.type === 'reasoning') thinking += countChars(block.text);
    else if (block.type === 'text') output += countChars(block.text);
  }
  return { thinking, output };
}

// Only `.parse` is used by the projection seam (persisted-cache rows and the
// wire boundary), so a strict little parser keeps this bundle zod-free. It
// returns the same reference so an unchanged view keeps reference identity.
function makeSchema() {
  return {
    parse(value) {
      if (typeof value !== 'object' || value === null) {
        throw new Error('charStats: state must be an object');
      }
      const thinkingChars = value.thinkingChars;
      const outputChars = value.outputChars;
      if (!Number.isFinite(thinkingChars) || thinkingChars < 0
        || !Number.isFinite(outputChars) || outputChars < 0) {
        throw new Error('charStats: invalid character totals');
      }
      return value;
    },
  };
}

export const charStatsProjection = {
  key: 'charStats',
  stateVersion: 1,
  stateSchema: makeSchema(),
  init: () => ({ thinkingChars: 0, outputChars: 0 }),
  apply: (state, event) => {
    // Every event that contributes nothing returns the same reference so the
    // change feed's Object.is gate stays quiet.
    if (!event || event.type !== 'assistant/message') return state;
    const counted = charsOfMessage(event.data && event.data.message);
    if (counted.thinking === 0 && counted.output === 0) return state;
    return {
      thinkingChars: state.thinkingChars + counted.thinking,
      outputChars: state.outputChars + counted.output,
    };
  },
  wire: {
    viewSchema: makeSchema(),
    view: (state) => state,
    summary: false,
  },
};

export async function apply(ctx) {
  await ctx.sessionProjections.register(charStatsProjection);
}
