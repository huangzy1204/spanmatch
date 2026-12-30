{
  const input = $('article'),
    targets = $('targets'),
    quotes = $('quotes'),
    pct = $('ePercent');
  const status = {
    Exact: '完全命中',
    Partial: '部分命中',
    MissingQuote: '原文未找到',
    AmbiguousQuote: '多处同文',
    Duplicate: '重复引用',
    WrongLabel: '标签不符',
    BelowThreshold: '重叠不足',
    Competing: '已被其他引用占用',
    Unrelated: '无关片段',
  };
  const cp = (s) => Array.from(s).length;
  function count() {
    $('articleLen').textContent = cp(input.value) + ' 个码点 · 换行计一个位置';
  }
  function jump(range) {
    const text = input.value;
    const chars = Array.from(text);
    const begin = chars.slice(0, range.start).join('').length,
      end = begin + chars.slice(range.start, range.stop).join('').length;
    input.focus();
    input.setSelectionRange(begin, end);
    // Measure a mirror with the same type and wrapping for long paragraphs.
    const mirror = document.createElement('div'),
      style = getComputedStyle(input);
    mirror.style.cssText =
      'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:border-box';
    for (const key of ['font', 'lineHeight', 'letterSpacing', 'padding', 'wordBreak', 'tabSize'])
      mirror.style[key] = style[key];
    mirror.style.width = input.clientWidth + 'px';
    mirror.textContent = text.slice(0, begin);
    const marker = document.createElement('span');
    marker.textContent = '│';
    mirror.append(marker);
    document.body.append(mirror);
    input.scrollTop = Math.max(0, marker.offsetTop - input.clientHeight / 3);
    mirror.remove();
    input.scrollIntoView({ block: 'center' });
  }
  function example() {
    input.value = '周一记录：北门关闭。\n周二记录：北门关闭，改走南门。';
    targets.value = ['北门关闭', '改走南门']
      .map((w) => {
        const pos = cp(input.value.slice(0, input.value.lastIndexOf(w)));
        return pos + ' ' + (pos + cp(w));
      })
      .join('\n');
    quotes.value = '北门关闭|周二记录：|，\n北门关闭\n改走南门\n改走南门\n东门关闭';
    pct.value = 100;
    count();
  }
  function render(out) {
    let text = input.value;
    if (!text.trim() || text.length > 650000)
      throw Error('请先输入原文，页面上限为650000个UTF-16单位。');
    if (!pct.value || !pct.validity.valid) throw Error('请输入 0 到 100 之间的阈值。');
    let gold = parseRanges(targets, cp(text));
    const claims = [];
    for (const [i, line] of quotes.value.split('\n').entries()) {
      if (!line.trim()) continue;
      const parts = line.split('|');
      if (parts.length > 4 || !parts[0].trim())
        throw Error('引文第' + (i + 1) + '行格式错误。含换行或竖线的引文请使用JSON接口。');
      const [quote, prefix = '', suffix = '', label = '证据'] = parts;
      claims.push({ quote, prefix, suffix, label });
    }
    if (gold.length > 1500 || claims.length > 150 || text.length * claims.length > 24000000)
      throw Error('超出交互页容量，请改用批量处理工具。');
    const response = runReview({
      mode: 'evidence',
      text,
      threshold_bps: Math.round(Number(pct.value) * 100),
      gold,
      claims,
    });
    const { counts, rows, missed } = response.report;
    const m = add(out, 'measure', '', 'div');
    uiMetric(m, 'F1', frac(counts.f1));
    uiMetric(m, '命中', counts.tp);
    uiMetric(m, '多报', counts.fp, counts.fp > 0);
    uiMetric(m, '漏报', counts.fn, counts.fn > 0);
    const list = add(out, 'list', '', 'div');
    for (const r of rows) {
      const el = add(list, 'item', '', 'div');
      add(el, 'ord', 'P' + (r.claim + 1));
      const str = claims[r.claim].quote;
      add(el, 'itemText', cp(str) > 62 ? Array.from(str).slice(0, 60).join('') + '…' : str);
      add(
        el,
        r.status === 'Exact' || r.status === 'Partial' ? 'fine' : 'warn',
        status[r.status],
        'strong'
      );
      if (r.reference !== undefined)
        add(el, 'why', '对应 G' + (r.reference + 1) + ' · ' + frac(r.overlap / r.union_size));
      const opts = r.source.ranges;
      if (opts.length) {
        let k = 0;
        const btn = add(
          el,
          '',
          opts.length === 1 ? bandText(opts[0]) : '查看候选 · ' + r.source.count + '处',
          'button'
        );
        btn.onclick = () => {
          jump(opts[k]);
          if (opts.length > 1) {
            btn.textContent = '已定位 ' + (k + 1) + '/' + opts.length + ' · 再点切换';
            k = (k + 1) % opts.length;
          }
        };
      }
    }
    if (missed.length) {
      const el = add(out, 'extras', '漏掉的参考片段 ', 'div');
      missed.forEach((i) => {
        const b = add(el, 'microbutton', 'G' + (i + 1) + ' ' + bandText(gold[i]), 'button');
        b.onclick = () => jump(gold[i]);
      });
    }
    add(
      out,
      'callout',
      '点区间可定位原文。重复引文最多显示前八个位置。报告只导出状态、位置和计数。此工具比较逐字引文，不评判回答的语义。',
      'p'
    );
    return { mode: 'evidence', ...response };
  }
  const current = lab('evidence', example, render);
  input.addEventListener('input', count);
  $('makeGold').onclick = () => {
    const a = input.selectionStart,
      b = input.selectionEnd;
    if (a === b) {
      $('evidenceError').textContent = '请先在原文中选中要评测的片段。';
      return;
    }
    const line = cp(input.value.slice(0, a)) + ' ' + cp(input.value.slice(0, b));
    const rows = targets.value.split('\n').filter((s) => s.trim());
    if (!rows.includes(line)) rows.push(line);
    targets.value = rows.join('\n');
    current.dirty();
  };
  $('loadArticle').onclick = () => $('articleFile').click();
  $('articleFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const err = $('evidenceError');
    try {
      if (f.size > 2600000) throw Error('请使用2.6MB内的UTF-8文本。');
      const str = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
      if (str.length > 650000) throw Error('文件过长，请改用JSONL命令行。');
      input.value = str;
      targets.value = '';
      quotes.value = '';
      count();
      current.dirty();
      err.textContent = '原文已载入，旧坐标已清空。请标出参考范围并填入引文。';
    } catch (cause) {
      current.invalidate(cause instanceof TypeError ? '文件需要使用 UTF-8 编码。' : cause.message);
    }
    e.target.value = '';
  };
}
