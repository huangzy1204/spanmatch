{
  const field = $('pairs'),
    cut = $('cut'),
    interval = $('resample');
  const item = (start, stop, label = '地点') => ({ start, stop, label });
  const data = (id, gold, a, b) => ({ id, size: 20, gold, a, b });
  const x = item(0, 4),
    y = item(6, 8, '人物'),
    z = item(11, 14, '机构');
  const initial = [
    data('样本01', [x, y], [x], [x, y]),
    data('样本02', [x], [x], [item(0, 3)]),
    data('样本03', [x, y, z], [y], [x]),
    data('样本04', [y], [y, y], [y]),
    data('样本05', [z], [], [z]),
    data('样本06', [x, z], [x, z], [x, z]),
  ];
  const encode = (rows) => rows.map((s) => JSON.stringify(s)).join('\n');
  const presets = ['useExamples', 'useReal', 'useCustom'];
  let names = null,
    custom = '',
    source = 0,
    reversed = false;
  function mark(n) {
    source = n;
    $('reverse').setAttribute('aria-pressed', String(reversed));
    presets.forEach((id, i) => $(id).setAttribute('aria-pressed', String(n === i)));
    $('pairSource').textContent =
      n === 0 ? '6 条教学样本' : n === 1 ? '24 句　' + names[0] + ' / ' + names[1] : '本地输入';
  }
  function load(n) {
    if (source === 2) custom = field.value;
    reversed = false;
    names = n === 1 ? ['Jieba', 'PKUSEG'] : null;
    field.value =
      n === 0
        ? encode(initial)
        : n === 1
          ? encode(samplesData.real.samples.map(({ text, ...row }) => row))
          : custom;
    $('pairEditor').open = n === 2;
    cut.value = 100;
    interval.checked = true;
    mark(n);
  }
  function reset() {
    custom = '';
    source = 0;
    load(0);
  }
  function read() {
    const text = field.value;
    if (!text.trim()) throw Error('请填入至少一个样本。');
    if (text.length > 3000000) throw Error('输入超过页面上限，请用批量工具。');
    const rows = runReview({ mode: 'parse_samples', input: text }).report;
    if (rows.length > 2000) throw Error('页面一次比较 1 至 2,000 条样本。');
    let spans = 0,
      work = 0;
    for (const d of rows) {
      spans += d.gold.length + d.a.length + d.b.length;
      work += d.gold.length * (d.a.length + d.b.length);
      if (
        spans > 50000 ||
        (Number(cut.value) !== 100 &&
          (work > 2000000 || Math.max(d.a.length, d.b.length, d.gold.length) > 220))
      )
        throw Error('当前配对规模超出页面限制，请分批或使用命令行。');
    }
    return rows;
  }
  function signed(value) {
    if (value === 0) return '0';
    const mag = Math.abs(value * 100);
    return (value < 0 ? '−' : '+') + (mag < 0.01 ? mag.toExponential(1) : Number(mag.toFixed(2)));
  }
  let curveKey = null,
    cachedCurve = null,
    keepExpanded = false;
  function curveFor(samples) {
    // The curve does not depend on the chosen threshold or bootstrap setting.
    const key = (reversed ? 'b' : 'a') + field.value;
    if (curveKey === key) return cachedCurve;
    curveKey = null;
    cachedCurve = null;
    const size = samples.reduce((n, d) => n + d.gold.length * (d.a.length + d.b.length), 0);
    if (size > 2000000 || samples.some((d) => Math.max(d.gold.length, d.a.length, d.b.length) > 220))
      return null;
    // Avoid running many dense augmentations on the browser's main thread.
    if (
      size > 120000 &&
      !samples.every((d) =>
        [d.gold, d.a, d.b].every((xs) => xs.every((s, i) => !i || xs[i - 1].stop <= s.start))
      )
    )
      return null;
    cachedCurve = runReview({ mode: 'comparison_curve', samples }).report;
    curveKey = key;
    return cachedCurve;
  }
  function render(out) {
    if (!cut.value || !cut.validity.valid) throw Error('请输入 0 到 100 之间的阈值。');
    const rows = read();
    const samples = reversed ? rows.map((d) => ({ ...d, a: d.b, b: d.a })) : rows;
    const bootstrap = samples.length > 1 && interval.checked;
    const answer = runReview({
      mode: 'compare',
      threshold_bps: Math.round(+cut.value * 100),
      bootstrap,
      samples,
    });
    const r = answer.report,
      m = add(out, 'measure', '', 'div');
    uiMetric(m, 'A · ' + (names?.[0] || 'F1'), frac(r.micro.a.f1));
    uiMetric(m, 'B · ' + (names?.[1] || 'F1'), frac(r.micro.b.f1));
    uiMetric(m, '变化（百分点）', signed(r.micro.delta_f1), r.micro.delta_f1 < 0);
    if (reversed) add(out, 'sampling', '当前已互换 A 和 B。原始输入保持不变。', 'p');
    if (answer.interval) {
      const d = answer.interval;
      add(
        out,
        'sampling',
        '配对重采样 ' +
          d.draws +
          ' 次，F1 差值的 95% 百分位区间为 [' +
          signed(d.low) +
          ', ' +
          signed(d.high) +
          '] 个百分点。' +
          (d.low <= 0 && d.high >= 0 ? '区间包含零。' : '') +
          '样本量小或同源时仅供参考。',
        'p'
      );
    } else if (interval.checked) add(out, 'sampling', '只有一个样本，已跳过重采样。', 'p');
    const series = curveFor(samples);
    const expanded = keepExpanded;
    keepExpanded = false;
    drawComparison(out, series, r.threshold_bps, expanded, (t) => {
      cut.value = t / 100;
      keepExpanded = true;
      state.update();
    });
    const tools = add(out, 'row pairfilter', '', 'div');
    const opts = [
      '全部 ' + r.documents.length,
      '退步 ' + r.regressed,
      '进步 ' + r.improved,
      '持平 ' + r.unchanged,
      '持平但命中项变化',
    ];
    const controls = add(tools, 'formrow', '', 'div');
    const selector = add(controls, '', '', 'select');
    selector.setAttribute('aria-label', '筛选对比结果');
    opts.forEach((s, i) => selector.add(new Option(s, i)));
    const sort = add(controls, '', '', 'select');
    sort.setAttribute('aria-label', '排序');
    ['原始顺序', '退步最多', '进步最多', '丢失最多'].forEach((s, i) => sort.add(new Option(s, i)));
    const search = add(tools, '', '', 'input');
    search.type = 'search';
    search.placeholder = '查找文档 ID';
    search.setAttribute('aria-label', '查找文档 ID');
    const area = add(out, 'pairTable', '', 'div');
    const page = add(out, 'tagpages', '', 'div');
    function head(parent, labels = false) {
      const line = add(parent, 'diffRow diffHead', '', 'div');
      for (const s of [
        labels ? '标签' : '文档',
        'A · F1',
        'B · F1',
        '变化 (pp)',
        ...(labels ? [] : ['新命中', '丢失', '共同漏报', '多报 A / B']),
      ])
        add(line, '', s);
      if (labels) line.classList.add('labels');
    }
    function paint(line, id, change) {
      const label = add(line, 'diffId', id, 'b');
      label.title = id;
      for (const name of ['a', 'b']) {
        const cell = add(line, 'ratioCell', frac(change[name].f1));
        const rule = add(cell, 'rule', '');
        const bar = add(rule, 'bar-' + name, '');
        bar.style.width = change[name].f1 * 100 + '%';
      }
      add(
        line,
        change.delta_f1 < 0 ? 'neg' : change.delta_f1 > 0 ? 'pos' : '',
        signed(change.delta_f1),
        'strong'
      );
    }
    function view(p = 0) {
      area.replaceChildren();
      page.replaceChildren();
      const selected = +selector.value;
      const included = [];
      r.documents.forEach((d, i) => {
        const v = d.change.delta_f1;
        if (
          d.id.includes(search.value) &&
          [true, v < 0, v > 0, v === 0, v === 0 && (d.gained.length || d.lost.length)][selected]
        )
          included.push(i);
      });
      const doc = (i) => r.documents[i];
      if (+sort.value === 1) included.sort((a, b) => doc(a).change.delta_f1 - doc(b).change.delta_f1);
      if (+sort.value === 2) included.sort((a, b) => doc(b).change.delta_f1 - doc(a).change.delta_f1);
      if (+sort.value === 3) included.sort((a, b) => doc(b).lost.length - doc(a).lost.length);
      head(area);
      if (!included.length) add(area, 'callout', '没有符合条件的样本。', 'p');
      const size = 20;
      for (const i of included.slice(p * size, (p + 1) * size)) {
        const row = r.documents[i],
          src = samples[i],
          item = add(area, 'pairsection drill', '', 'details');
        const line = add(item, 'diffRow', '', 'summary');
        paint(line, row.id, row.change);
        for (const [k, cls] of [
          ['gained', 'pos'],
          ['lost', 'neg'],
          ['both_missed', ''],
        ]) {
          add(line, row[k].length ? cls : '', row[k].length);
        }
        add(line, '', row.extra_a.length + ' / ' + row.extra_b.length);
        const block = add(item, 'ranges', '', 'div');
        item.ontoggle = () => {
          if (!item.open || block.childNodes.length) return;
          const entries = [
            ['gained', '新命中', 'gold'],
            ['lost', '丢失', 'gold'],
            ['both_missed', '共同漏报', 'gold'],
            ['extra_a', 'A 多报', 'a'],
            ['extra_b', 'B 多报', 'b'],
          ];
          for (const [key, title, side] of entries)
            if (row[key].length) {
              const values = row[key].map((j) => {
                const q = src[side][j];
                return '#' + (j + 1) + ' ' + q.label + ' ' + bandText(q);
              });
              add(block, '', title + '　' + values.join('，'), 'div');
            }
          if (!block.childNodes.length)
            add(block, '', '没有新增、丢失或共同漏报的参考项，双方均无多报。');
        };
      }
      if (included.length > size) {
        const prev = add(page, 'microbutton', '上一页', 'button');
        prev.disabled = p === 0;
        prev.onclick = () => view(p - 1);
        add(page, '', p + 1 + ' / ' + Math.ceil(included.length / size));
        const next = add(page, 'microbutton', '下一页', 'button');
        next.disabled = (p + 1) * size >= included.length;
        next.onclick = () => view(p + 1);
      }
    }
    search.oninput = sort.onchange = selector.onchange = () => view();
    view();
    const cats = add(out, 'categories', '', 'details');
    add(cats, '', '逐标签查看 · ' + r.labels.length + ' 类', 'summary');
    cats.ontoggle = () => {
      if (!cats.open || cats.children.length > 1) return;
      head(cats, true);
      for (const s of r.labels) paint(add(cats, 'diffRow labels', '', 'div'), s.label, s.change);
    };
    add(
      out,
      'callout',
      '展开一行查看原始下标。pp 表示百分点。导出包含全部记录，不受当前筛选影响。',
      'p'
    );
    return {
      mode: 'compare',
      swapped: reversed,
      ...answer,
      ...(series ? { curve: series } : {}),
      ...(names ? { names: [...names] } : {}),
    };
  }
  const state = lab('compare', reset, render);
  field.addEventListener('input', () => {
    names = null;
    reversed = false;
    mark(2);
  });
  presets.forEach(
    (id, i) =>
      ($(id).onclick = () => {
        load(i);
        if (field.value.trim()) state.update();
        else {
          state.invalidate('');
          field.focus();
        }
      })
  );
  $('pairUpload').onclick = () => $('pairFile').click();
  $('pairFile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 3000000) throw Error('页面只读 3 MB 以内的本机文件。');
      field.value = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
      names = null;
      reversed = false;
      mark(2);
      $('pairEditor').open = true;
      state.dirty();
    } catch (err) {
      state.invalidate(err instanceof TypeError ? '文件需要使用 UTF-8 编码。' : err.message);
    }
    e.target.value = '';
  };
  $('reverse').onclick = () => {
    try {
      read();
      reversed = !reversed;
      if (names) names.reverse();
      mark(source);
      state.update();
    } catch (err) {
      state.invalidate(err instanceof TypeError ? '文件需要使用 UTF-8 编码。' : err.message);
    }
  };
}
