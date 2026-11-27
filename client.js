// Live character counter: one 'conversation.composer.dock' entry beside the
// shipped activity and usage pills. It reads the Chat snapshot's live partial
// assistant plus the finalized assistant steps of the latest turn, so both
// numbers grow while the model streams and then stay on that turn when it
// settles.

window.__ModuleLoader__.load({
  id: 'dsh-char-counter',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'char-counter';

    const EMPTY_LEGACY = { nodes: [], partial: null };
    const EMPTY_SNAPSHOT = { legacy: EMPTY_LEGACY };

    // Count visible characters (Unicode code points), ignoring whitespace so
    // the reading matches "字" rather than every space of formatting.
    function countChars(text) {
      let n = 0;
      for (const ch of text) {
        if (!/\s/.test(ch)) n += 1;
      }
      return n;
    }

    function sumBlocks(blocks, kind) {
      if (!blocks) return 0;
      let n = 0;
      for (const block of blocks) {
        if (block && block.kind === kind && typeof block.text === 'string') {
          n += countChars(block.text);
        }
      }
      return n;
    }

    // The turn to report: the streaming turn when one is live, otherwise the
    // newest finalized turn carried by the loaded window.
    function latestTurn(nodes, partial) {
      let turn;
      for (const node of nodes) {
        if (node && node.kind === 'assistant' && (turn === undefined || node.turn > turn)) {
          turn = node.turn;
        }
      }
      if (partial && (turn === undefined || partial.turn > turn)) turn = partial.turn;
      return turn;
    }

    // A user or steering message after the last finalized assistant step means
    // the next reply has not produced a token yet: the previous turn's reading
    // would be stale, so wait rather than show it as the current reply.
    function awaitingReply(nodes) {
      let lastAssistant = -1;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node && node.kind === 'assistant') lastAssistant = i;
      }
      for (let i = lastAssistant + 1; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (node && (node.kind === 'user' || node.kind === 'steering')) return true;
      }
      return false;
    }

    function tally(nodes, partial) {
      if (!partial && awaitingReply(nodes)) return null;
      const turn = latestTurn(nodes, partial);
      if (turn === undefined) return null;
      let thinking = 0;
      let output = 0;
      for (const node of nodes) {
        if (!node || node.kind !== 'assistant' || node.turn !== turn) continue;
        thinking += sumBlocks(node.blocks, 'reasoning');
        output += sumBlocks(node.blocks, 'text');
      }
      if (partial && partial.turn === turn) {
        thinking += sumBlocks(partial.blocks, 'reasoning');
        output += sumBlocks(partial.blocks, 'text');
      }
      if (thinking === 0 && output === 0) return null;
      return { turn, thinking, output };
    }

    const anchorStyle = {
      display: 'inline-flex',
      minWidth: 0,
      fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
      lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
    };

    const pillStyle = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      boxSizing: 'border-box',
      maxWidth: '100%',
      padding: '1px 8px',
      borderRadius: 'var(--dsw-radius-sm, 6px)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-tertiary)',
      font: 'inherit',
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 'inherit',
      whiteSpace: 'nowrap',
    };

    const labelStyle = {
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    };

    const speedStyle = {
      whiteSpace: 'nowrap',
      fontVariantNumeric: 'tabular-nums',
    };

    const sepStyle = {
      flex: 'none',
      margin: '0 6px',
      color: 'var(--dsw-alias-separator-primary)',
    };

    const fallbackT = (key, vars) => {
      if (key === 'output') return `输出 ${vars.count} 字`;
      if (key === 'speed') return `${vars.speed} 字/秒`;
      if (key === 'totalThinking') return `总思考 ${vars.count} 字`;
      if (key === 'totalOutput') return `总输出 ${vars.count} 字`;
      return `思考 ${vars.count} 字`;
    };

    function useNoopSelector(selector) {
      return selector(EMPTY_SNAPSHOT);
    }

    function formatSpeed(value) {
      const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
      return String(rounded);
    }

    const SAMPLE_MS = 250;
    const WINDOW_MS = 3000;
    const MIN_SPAN_MS = 600;

    // Client-side speeds: the partial assistant carries no timestamps, so sample
    // (time, chars) per channel while the turn streams and divide the newest
    // window's growth by its span. Samples keep flowing during a stall so a
    // reading falls with it, and freeze when the turn settles.
    function useRates(values, turn, running) {
      const store = React.useRef({ turn: undefined, series: { thinking: [], output: [] } });
      const [, tick] = React.useReducer((n) => n + 1, 0);
      const state = store.current;
      if (state.turn !== turn) {
        state.turn = turn;
        state.series = { thinking: [], output: [] };
      }
      const now = Date.now();
      if (running) {
        for (const name of ['thinking', 'output']) {
          const samples = state.series[name];
          const last = samples[samples.length - 1];
          if (!last || last.value !== values[name] || now - last.t >= SAMPLE_MS) {
            samples.push({ t: now, value: values[name] });
          }
          while (samples.length > 2 && now - samples[0].t > WINDOW_MS) samples.shift();
        }
      }
      const rate = (samples) => {
        if (samples.length < 2) return null;
        const span = samples[samples.length - 1].t - samples[0].t;
        if (span < MIN_SPAN_MS) return null;
        const value = ((samples[samples.length - 1].value - samples[0].value) * 1000) / span;
        return value > 0 ? value : null;
      };
      React.useEffect(() => {
        if (!running) return undefined;
        const id = setInterval(tick, SAMPLE_MS);
        return () => clearInterval(id);
      }, [running]);
      return { thinking: rate(state.series.thinking), output: rate(state.series.output) };
    }

    function TextLinesIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 14 14',
        'aria-hidden': true,
        style: { flex: 'none' },
      },
      h('rect', { x: 1.5, y: 3, width: 11, height: 1.6, rx: 0.8, fill: 'currentColor' }),
      h('rect', { x: 1.5, y: 6.2, width: 11, height: 1.6, rx: 0.8, fill: 'currentColor' }),
      h('rect', { x: 1.5, y: 9.4, width: 7, height: 1.6, rx: 0.8, fill: 'currentColor' }));
    }

    function CharCounter(props) {
      // Hook order stays fixed: a missing seat falls back to an empty snapshot.
      const useChat = typeof props.useChat === 'function' ? props.useChat : useNoopSelector;
      const nodes = useChat((snapshot) => (snapshot.legacy || EMPTY_LEGACY).nodes);
      const partial = useChat((snapshot) => (snapshot.legacy || EMPTY_LEGACY).partial);
      const counts = React.useMemo(() => tally(nodes, partial), [nodes, partial]);
      const rates = useRates(
        counts ? { thinking: counts.thinking, output: counts.output } : { thinking: 0, output: 0 },
        counts ? counts.turn : undefined,
        counts !== null && partial !== null,
      );
      if (!counts) return null;

      const t = typeof props.t === 'function' ? props.t : fallbackT;
      const speedText = (value) => t('speed', { speed: formatSpeed(value) });
      const groups = [];
      if (counts.thinking > 0) {
        groups.push({
          label: t('thinking', { count: String(counts.thinking) }),
          speed: rates.thinking !== null ? speedText(rates.thinking) : null,
        });
      }
      if (counts.output > 0) {
        groups.push({
          label: t('output', { count: String(counts.output) }),
          speed: rates.output !== null ? speedText(rates.output) : null,
        });
      }
      const text = groups
        .map((group) => (group.speed === null ? group.label : `${group.label} (${group.speed})`))
        .join(' · ');

      const children = [h(TextLinesIcon, { key: 'icon' })];
      groups.forEach((group, index) => {
        if (index > 0) {
          children.push(h('span', { key: `sep-${index}`, style: sepStyle, 'aria-hidden': true }, '·'));
        }
        if (group.speed === null) {
          children.push(h('span', { key: `group-${index}`, style: labelStyle }, group.label));
        } else {
          children.push(h('span', { key: `group-${index}`, style: labelStyle },
            group.label,
            ' (',
            h('span', { style: speedStyle }, group.speed),
            ')'));
        }
      });

      return h('span', { style: anchorStyle, 'data-char-counter': '' },
        h('span', { style: pillStyle, title: text, 'aria-label': text }, children));
    }

    function formatCount(value) {
      return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function BarChartIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 14 14',
        'aria-hidden': true,
        style: { flex: 'none' },
      },
      h('rect', { x: 2, y: 7.5, width: 2.4, height: 4.2, rx: 0.9, fill: 'currentColor' }),
      h('rect', { x: 5.8, y: 4.5, width: 2.4, height: 7.2, rx: 0.9, fill: 'currentColor' }),
      h('rect', { x: 9.6, y: 2.3, width: 2.4, height: 9.4, rx: 0.9, fill: 'currentColor' }));
    }

    function useNoopProjection() {
      return undefined;
    }

    // Whole-conversation reasoning total, read from the host `charStats`
    // projection so paging and compaction cannot shrink it.
    // Whole-conversation reasoning and output totals, read from the host
    // `charStats` projection so paging and compaction cannot shrink them.
    function SessionTotalsCounter(props) {
      const useProjection = typeof props.useProjection === 'function' ? props.useProjection : useNoopProjection;
      const value = useProjection('charStats');
      if (!value || (!(value.thinkingChars > 0) && !(value.outputChars > 0))) return null;
      const t = typeof props.t === 'function' ? props.t : fallbackT;
      const groups = [];
      if (value.thinkingChars > 0) groups.push(t('totalThinking', { count: formatCount(value.thinkingChars) }));
      if (value.outputChars > 0) groups.push(t('totalOutput', { count: formatCount(value.outputChars) }));
      const text = groups.join(' · ');
      const children = [h(BarChartIcon, { key: 'icon' })];
      groups.forEach((group, index) => {
        if (index > 0) {
          children.push(h('span', { key: `sep-${index}`, style: sepStyle, 'aria-hidden': true }, '·'));
        }
        children.push(h('span', { key: `group-${index}`, style: labelStyle }, group));
      });
      return h('span', { style: anchorStyle, 'data-char-counter-session': '' },
        h('span', { style: pillStyle, title: text, 'aria-label': text }, children));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, 'zh', {
            thinking: '思考 {count} 字',
            output: '输出 {count} 字',
            speed: '{speed} 字/秒',
            totalThinking: '总思考 {count} 字',
            totalOutput: '总输出 {count} 字',
          }),
          'char-counter: zh',
        );
        ctx.effect(
          () => ctx.locale.register(NS, 'en', {
            thinking: '{count} chars thought',
            output: '{count} chars output',
            speed: '{speed} chars/s',
            totalThinking: '{count} chars thought total',
            totalOutput: '{count} chars output total',
          }),
          'char-counter: en',
        );
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'char-counter',
          order: 5,
          locale: NS,
        }, CharCounter));
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'char-counter-session',
          order: 6,
          locale: NS,
        }, SessionTotalsCounter));
      },
    };
  },
});
