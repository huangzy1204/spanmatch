{
  const input = $('columns'),
    scheme = $('scheme'),
    cut = $('tagCut');
  const examples = {
    BIO: '小 B-PER B-PER\n林 I-PER I-PER\n去 O O\n广 B-LOC B-LOC\n州 I-LOC O',
    BIOES: '小 B-PER B-PER\n林 E-PER E-PER\n去 O O\n广 B-LOC S-LOC\n州 E-LOC O',
    BILOU: '小 B-PER B-PER\n林 L-PER L-PER\n去 O O\n广 B-LOC U-LOC\n州 L-LOC O',
  };
  function example() {
    input.value = examples[scheme.value];
    cut.value = 100;
  }
  function selectLines(lines, first, last) {
    const start = lines.slice(0, first - 1).reduce((n, s) => n + s.length + 1, 0);
    const end = start + lines.slice(first - 1, last).join('\n').length;
    input.focus();
    input.setSelectionRange(start, end);
    input.scrollTop = Math.max(0, (first - 2) * parseFloat(getComputedStyle(input).lineHeight));
    input.scrollIntoView({ block: 'center' });
  }
  function render(out) {
    if (!cut.value || !cut.validity.valid) throw Error('请输入 0 到 100 之间的阈值。');
    if (!input.value.trim()) throw Error('请至少输入一行标注。');
    const lines = input.value.split('\n');
    if (input.value.length > 500000 || lines.length > 10000)
      throw Error('页面支持至多一万行和五十万个 UTF-16 单位。大文件请使用原生命令行。');
    const result = JSON.parse(
      scoreSpans(
        JSON.stringify({
          mode: 'conll',
          scheme: scheme.value,
          input: input.value,
          threshold_bps: Math.round(100 * Number(cut.value)),
        })
      )
    );
    if (!result.ok) {
      const [kind, line] = result.detail || [];
      const issues = {
        MissingColumn: '至少需要参考、预测两列。',
        BadGoldTag: '参考标签或边界不符合所选格式。',
        BadPredictedTag: '预测标签或边界不符合所选格式。',
      };
      if (line && issues[kind]) {
        selectLines(lines, line, line);
        throw Error('第 ' + line + ' 行 · ' + issues[kind]);
      }
      throw Error(kind === 'NoSentences' ? '没有可评分的句子。' : '请检查输入格式。');
    }
    const { report, spans } = result;
    const m = add(out, 'measure', '', 'div');
    const { tp, fp, fn, f1 } = report.micro;
    uiMetric(m, '实体 F1', frac(f1));
    uiMetric(m, '命中', tp);
    uiMetric(m, '多报', fp, fp > 0);
    uiMetric(m, '漏报', fn, fn > 0);
    uiMetric(m, '句子', spans.length);
    if (!tp && !fp && !fn) add(out, 'callout', '两侧都没有标出实体。F1 按零计。', 'p');
    const entries = [];
    for (const [i, d] of spans.entries()) {
      const first = Number(d.id.slice(5)),
        row = report.documents[i];
      for (const h of row.hits)
        entries.push({ first, g: d.gold[h.gold], p: d.predicted[h.predicted], h });
      for (const j of row.missed) entries.push({ first, g: d.gold[j] });
      for (const j of row.extra) entries.push({ first, p: d.predicted[j] });
    }
    if (entries.length) {
      entries.sort((a, b) => a.first - b.first || (a.g || a.p).start - (b.g || b.p).start);
      const list = add(out, 'list taglist', '', 'div');
      const nav = add(out, 'tagpages', '', 'div');
      const pageSize = 20;
      function show(start) {
        list.replaceChildren();
        nav.replaceChildren();
        for (const { g, p, h, first } of entries.slice(start, start + pageSize)) {
          const item = add(list, 'item', '', 'div');
          add(item, h ? 'fine' : 'warn', h ? '命中' : g ? '漏报' : '多报', 'strong');
          add(item, 'itemText', (g || p).label + (h ? ' · ' + frac(h.overlap / h.union_size) : ''));
          for (const [name, range] of [
            ['参考', g],
            ['预测', p],
          ]) {
            const col = add(item, 'columnLink', '', 'span');
            if (!range) {
              col.textContent = name + ' —';
              continue;
            }
            const a = first + range.start,
              b = first + range.stop - 1;
            const btn = add(col, '', name + ' ' + (a === b ? a : a + '–' + b) + ' 行', 'button');
            btn.onclick = () => selectLines(lines, a, b);
          }
        }
        if (entries.length <= pageSize) return;
        const prev = add(nav, 'microbutton', '上一页', 'button');
        prev.disabled = start === 0;
        prev.onclick = () => show(start - pageSize);
        add(
          nav,
          'ord',
          start + 1 + '–' + Math.min(entries.length, start + pageSize) + ' / ' + entries.length
        );
        const next = add(nav, 'microbutton', '下一页', 'button');
        next.disabled = start + pageSize >= entries.length;
        next.onclick = () => show(start + pageSize);
      }
      show(0);
      add(
        out,
        'callout',
        '点行号可选中对应词元。报告包含实体类别、句首行号及句内位置，不包含原文列。',
        'p'
      );
    }
    return { mode: 'conll', scheme: scheme.value, ...result };
  }
  const current = lab(
    'tags',
    () => {
      scheme.value = 'BIO';
      example();
    },
    render
  );
  $('tagExample').onclick = () => {
    example();
    current.update();
  };
  $('loadTags').onclick = () => $('tagFile').click();
  $('tagFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const err = $('tagsError');
    try {
      if (f.size > 2000000) throw Error('请选择 2 MB 以内的 UTF-8 文件。');
      input.value = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
      current.dirty();
      err.textContent = '已载入标注，请选择对应的标签格式后重新计算。';
    } catch (cause) {
      current.invalidate(cause instanceof TypeError ? '无法读取 UTF-8 文本。' : cause.message);
    }
    e.target.value = '';
  };
}
