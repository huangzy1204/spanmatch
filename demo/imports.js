{
  const kind = $('sourceType'),
    unit = $('sourceUnit'),
    cut = $('importCut');
  const left = $('leftFileText'),
    right = $('rightFileText');
  const buffers = {
    doccano: [samplesData.gold, samplesData.predicted],
    label_studio: [samplesData.tasks, ''],
  };
  let selected = kind.value;
  const defaultValues = () =>
    kind.value === 'doccano' ? [samplesData.gold, samplesData.predicted] : [samplesData.tasks, ''];
  function switchFormat() {
    const double = kind.value === 'doccano';
    $('importFields').classList.toggle('full', !double);
    $('rightField').hidden = !double;
    $('leftTitle').textContent = double ? '参考标注' : '标注任务';
    $('formatHint').textContent = double
      ? '参考和预测按 ID 对齐。如果所有记录都没有 ID，原文必须能唯一对应。'
      : '每条纯文本任务需要一组有效标注和一组预测。支持 labels 区间，取消的标注会跳过。';
    selected = kind.value;
    [left.value, right.value] = buffers[selected];
  }
  function reset() {
    kind.value = 'doccano';
    unit.value = 'Scalar';
    cut.value = 100;
    buffers.doccano = defaultValues();
    buffers.label_studio = [samplesData.tasks, ''];
    switchFormat();
  }
  function render(out) {
    if (!cut.value || !cut.validity.valid) throw Error('请输入 0 到 100 之间的阈值。');
    if (left.value.length + right.value.length > 1500000)
      throw Error('当前文件过大，请使用原生命令行。');
    const t = Math.round(+cut.value * 100);
    const fields =
      kind.value === 'doccano' ? { gold: left.value, predicted: right.value } : { input: left.value };
    const response = runReview({ mode: kind.value, ...fields, unit: unit.value, threshold_bps: t });
    const { report, spans } = response,
      c = report.micro;
    const m = add(out, 'measure', '', 'div');
    uiMetric(m, '文档', spans.length);
    uiMetric(m, 'F1', frac(c.f1));
    uiMetric(m, '命中', c.tp);
    uiMetric(m, '多报', c.fp, c.fp > 0);
    uiMetric(m, '漏报', c.fn, c.fn > 0);
    const tools = add(out, 'row', '', 'div');
    add(tools, '', '逐条结果', 'h2');
    const controls = add(tools, 'formrow', '', 'div');
    const search = add(controls, '', '', 'input');
    search.type = 'search';
    search.placeholder = '查找文档 ID';
    search.setAttribute('aria-label', '查找文档 ID');
    const problems = add(controls, '', '', 'label');
    const tick = add(problems, '', '', 'input');
    tick.type = 'checkbox';
    problems.append(' 只看错例');
    const box = add(out, 'importList', '', 'div'),
      nav = add(out, 'tagpages', '', 'div');
    function show(start = 0) {
      box.replaceChildren();
      nav.replaceChildren();
      const sel = report.documents.flatMap((d, i) =>
        d.id.includes(search.value) && (!tick.checked || d.missed.length || d.extra.length) ? [i] : []
      );
      if (!sel.length) add(box, 'callout', '没有符合条件的文档。', 'p');
      for (const i of sel.slice(start, start + 20)) {
        const doc = report.documents[i],
          original = spans[i],
          r = doc.counts;
        const item = add(box, 'importItem', '', 'details');
        const heading = add(item, '', '', 'summary');
        add(heading, '', doc.id, 'b');
        add(heading, '', 'F1 ' + frac(r.f1));
        add(heading, 'pos', '命中 ' + r.tp);
        add(heading, r.fp ? 'neg' : '', '多报 ' + r.fp);
        add(heading, r.fn ? 'neg' : '', '漏报 ' + r.fn);
        const draw = (title, s) => title + ' ' + s.label + ' ' + bandText(s);
        const ranges = add(item, 'ranges', '', 'div');
        item.ontoggle = () => {
          if (!item.open || ranges.children.length) return;
          for (const h of doc.hits)
            add(
              ranges,
              '',
              draw('参考', original.gold[h.gold]) +
                '　↔　' +
                draw('预测', original.predicted[h.predicted]) +
                '　' +
                frac(h.overlap / h.union_size),
              'div'
            );
          for (const j of doc.missed) add(ranges, 'neg', draw('漏报', original.gold[j]), 'div');
          for (const j of doc.extra) add(ranges, 'neg', draw('多报', original.predicted[j]), 'div');
          if (!ranges.children.length) add(ranges, '', '两侧都没有标注。');
        };
      }
      if (sel.length <= 20) return;
      const back = add(nav, 'microbutton', '上一页', 'button');
      back.disabled = !start;
      back.onclick = () => show(start - 20);
      add(nav, '', start + 1 + '–' + Math.min(sel.length, start + 20) + ' / ' + sel.length);
      const more = add(nav, 'microbutton', '下一页', 'button');
      more.disabled = start + 20 >= sel.length;
      more.onclick = () => show(start + 20);
    }
    search.oninput = tick.onchange = () => show();
    show();
    add(
      out,
      'callout',
      '结果使用从 0 开始的 Unicode 码点坐标。报告不含正文，保留文档 ID 和标签。',
      'p'
    );
    return { mode: kind.value, unit: 'Scalar', input_unit: unit.value, ...response };
  }
  const state = lab('imports', reset, render);
  kind.onchange = () => {
    buffers[selected] = [left.value, right.value];
    switchFormat();
    state.dirty();
  };
  $('importExample').onclick = () => {
    buffers[selected] = defaultValues();
    switchFormat();
    unit.value = 'Scalar';
    cut.value = 100;
    state.update();
  };
  for (const [side, field] of [
    ['Left', left],
    ['Right', right],
  ]) {
    const picker = $(side.toLowerCase() + 'File');
    $('load' + side).onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      const at = selected;
      state.invalidate('读取中…');
      try {
        if (file.size > 3000000) throw Error('请选择 3 MB 以内的文件。');
        const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        if (at === selected) {
          field.value = raw;
          state.invalidate('已载入文件，请重新计算。');
        }
      } catch (e) {
        state.invalidate(e instanceof TypeError ? '文件需要使用 UTF-8 编码。' : e.message);
      }
      picker.value = '';
    };
  }
}
