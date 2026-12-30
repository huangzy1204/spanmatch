// Export a self-contained, printable document. Populate all user-controlled
// fields with textContent. Do not clone the live form, inputs or executable JS.
function renderReport(id, data) {
  const doc = document.implementation.createHTMLDocument('Spanmatch · ' + toolNames[id]);
  doc.documentElement.lang = 'zh-CN';
  const el = (tag, parent, text, cls = '') => {
    const item = doc.createElement(tag);
    if (text !== undefined) item.textContent = String(text);
    if (cls) item.className = cls;
    parent.append(item);
    return item;
  };
  const charset = el('meta', doc.head);
  charset.setAttribute('charset', 'utf-8');
  doc.head.prepend(charset);
  const policy = el('meta', doc.head);
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  const viewport = el('meta', doc.head);
  viewport.name = 'viewport';
  viewport.content = 'width=device-width,initial-scale=1';
  el(
    'style',
    doc.head,
    'body{font:15px/1.65 "Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif;color:#1b273a;max-width:950px;margin:0 auto;padding:32px 4%;font-variant-numeric:tabular-nums}' +
      '*{box-sizing:border-box;overflow-wrap:anywhere}header,footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;border-bottom:2px solid #1c4580;padding:10px 0}' +
      'header b{font-size:21px;color:#173f79}p,small,header,footer{color:#546579}footer{border-top:1px solid #cdd7e1;border-bottom:0;margin-top:29px;font-size:12px}' +
      'h1{font-size:27px;margin:24px 0 8px}h2{font-size:17px;margin:25px 0 10px;break-after:avoid}p{margin:9px 0}' +
      'table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:9px 7px;border-block:1px solid #dce4ef;text-align:left}th{background:#f0f4fb;color:#314662}' +
      'tr,figure,.rail{break-inside:avoid}figure{max-width:500px;margin:16px auto}figure svg{display:block;width:100%}figcaption{text-align:center;color:#56677b;font-size:13px}' +
      '.rail{height:16px;display:flex;margin:12px 0 8px;background:#ebeff5}.lane{background:#edf1f6;display:flex;margin:8px 0;padding:7px;flex-wrap:wrap;gap:4px}' +
      '.lane span{background:white;border:1px solid #cad7e5;padding:3px 8px}.lane .bad{color:#8a3e0d;background:#fff1db;border-color:#e9ab72}' +
      '.lab{display:inline-block;width:110px;color:#405275}strong{color:#154eaa}' +
      '@media(max-width:580px){body{font-size:14px;padding:17px 3%}td,th{font-size:12px;padding:5px 3px;overflow-wrap:anywhere}h1{font-size:23px}table{table-layout:fixed}}' +
      '@media print{body{padding:0;font-size:10pt}td,th{font-size:9pt}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}thead{display:table-header-group}}'
  );
  const main = doc.body;
  const header = el('header', main);
  el('b', header, 'Spanmatch');
  el(
    'span',
    header,
    'v' + buildVersion + '　/　' + new Date().toLocaleString('zh-CN', { hour12: false })
  );
  el('h1', main, toolNames[id] + '评测报告');
  const title = (t) => el('h2', main, t);
  const note = (t) => el('p', main, t);
  const pct = (n) => Number((n * 100).toFixed(3)) + '%';
  const summary = (c) => [c.tp, c.fp, c.fn, pct(c.precision), pct(c.recall), pct(c.f1)];
  const fields = ['命中', '多报', '漏报', '精确率', '召回率', 'F1'];
  function table(names, rows) {
    const t = el('table', main),
      head = el('tr', el('thead', t));
    for (const name of names) el('th', head, name);
    const body = el('tbody', t);
    for (const values of rows) {
      const row = el('tr', body);
      for (const v of values) el('td', row, v);
    }
    if (!rows.length) el('td', el('tr', body), '无记录').colSpan = names.length;
  }
  function bar(vals) {
    const total = vals.reduce((s, d) => s + d[1], 0);
    if (total > 0) {
      const rail = el('div', main, undefined, 'rail');
      for (const [name, value, color] of vals) {
        const piece = el('span', rail);
        piece.style.backgroundColor = color;
        piece.style.width = (100 * value) / total + '%';
        piece.title = name + ' ' + value;
      }
    }
    note(vals.map(([name, value]) => name + ' ' + value).join('　 /　 '));
  }
  function curve(points, t) {
    title('F1 与交并比阈值');
    const chart = el('figure', main);
    chart.innerHTML = chartShape(points, t);
    el('figcaption', chart, '横轴为 0–100% 的阈值，纵轴为 0–100% 的 F1。圆点标示当前值。');
    table(
      ['起始阈值', '命中', 'F1'],
      points.map((p) => [bps(p.threshold_bps), p.counts.tp, pct(p.counts.f1)])
    );
  }
  const indexList = (xs) => (xs.length ? xs.map((i) => i + 1).join(', ') : '—');
  function comparison(r, interval, names) {
    table(
      ['模型', ...fields],
      [
        ['A · ' + names[0], ...summary(r.micro.a)],
        ['B · ' + names[1], ...summary(r.micro.b)],
      ]
    );
    bar([
      ['进步', r.improved, '#3a8877'],
      ['持平', r.unchanged, '#9faec1'],
      ['退步', r.regressed, '#cc7948'],
    ]);
    note('B 相对 A 的微平均 F1 变化为 ' + (r.micro.delta_f1 * 100).toFixed(4) + ' 个百分点。');
    if (interval)
      note(
        '按文档进行 ' +
          interval.draws +
          ' 次配对重采样，种子 ' +
          interval.seed +
          '。95% 百分位区间 [' +
          (interval.low * 100).toFixed(5) +
          ', ' +
          (interval.high * 100).toFixed(5) +
          '] 个百分点。' +
          (interval.low <= 0 && interval.high >= 0 ? '该区间包含零。' : '')
      );
  }
  const r = data.report;
  if (r?.threshold_bps !== undefined)
    note('交并比阈值 ' + bps(r.threshold_bps) + '。坐标从 0 开始，区间右端不计入。');
  switch (id) {
    case 'spans':
    case 'tags':
    case 'imports': {
      const docs = id === 'spans' ? data.documents : data.spans;
      note(
        '文档 ' +
          r.documents.length +
          ' 条。' +
          (id === 'tags' ? '使用词元坐标，编号从句首的文件行号生成。' : '使用 Unicode 码点坐标。')
      );
      table(
        ['类别', ...fields],
        [['总体', ...summary(r.micro)], ...r.labels.map((s) => [s.label, ...summary(s.counts)])]
      );
      if (data.curve) curve(data.curve, r.threshold_bps);
      const rows = [];
      r.documents.forEach((d, i) => {
        const src = docs[i],
          fmt = (s) => s.label + ' ' + bandText(s);
        for (const h of d.hits)
          rows.push([
            d.id,
            fmt(src.gold[h.gold]),
            fmt(src.predicted[h.predicted]),
            pct(h.overlap / h.union_size),
            '命中',
          ]);
        for (const j of d.missed) rows.push([d.id, fmt(src.gold[j]), '—', '—', '漏报']);
        for (const j of d.extra) rows.push([d.id, '—', fmt(src.predicted[j]), '—', '多报']);
        if (!(d.hits.length + d.missed.length + d.extra.length))
          rows.push([d.id, '—', '—', '—', '空标注']);
      });
      title('配对明细');
      table(['文档', '参考区间', '预测区间', '交并比', '判定'], rows);
      break;
    }
    case 'redaction': {
      note('文档长度 ' + data.size + '。相邻和重合范围已合并，以下按位置计数。');
      const c = r.counts;
      bar([
        ['正确覆盖', c.tp, '#34806b'],
        ['漏遮', c.fn, '#bd523a'],
        ['误遮', c.fp, '#637fb9'],
      ]);
      note('应遮覆盖率　' + (c.tp + c.fn ? pct(c.recall) : '无应遮范围'));
      table(
        ['类型', '区间', '长度'],
        [
          ['漏遮', r.missed],
          ['误遮', r.overmasked],
          ['正确覆盖', r.covered],
        ].flatMap(([name, rows]) => rows.map((x) => [name, bandText(x), x.stop - x.start]))
      );
      break;
    }
    case 'evidence': {
      table(fields, [summary(r.counts)]);
      const states = {
        Exact: '完全命中',
        Partial: '部分命中',
        MissingQuote: '原文未找到',
        AmbiguousQuote: '多处同文',
        Duplicate: '重复引用',
        WrongLabel: '标签不符',
        BelowThreshold: '重叠不足',
        Competing: '参考被占用',
        Unrelated: '无关片段',
      };
      bar([
        ['命中', r.counts.tp, '#388777'],
        ['多报', r.counts.fp, '#bf6932'],
        ['漏报', r.counts.fn, '#899db6'],
      ]);
      table(
        ['序号', '判定', '候选总数', '候选坐标（前 8 处）', '关联参考'],
        r.rows.map((x) => [
          x.claim + 1,
          states[x.status],
          x.source.count,
          x.source.ranges.map(bandText).join(' ') || '—',
          x.reference === undefined ? '—' : x.reference + 1,
        ])
      );
      note('遗漏的参考序号　' + indexList(r.missed) + '。关联参考只帮助定位，未命中的条目不加分。');
      break;
    }
    case 'compare': {
      if (data.swapped) note('本次报告已互换 A 与 B。输入文件的 b 列为当前 A，a 列为当前 B。');
      comparison(r, data.interval, data.names || ['原模型', '对照模型']);
      if (data.curve) {
        title('不同阈值下的 F1');
        const fig = el('figure', main);
        fig.innerHTML = pairShape(data.curve, r.threshold_bps);
        el('figcaption', fig, '横轴为交并比阈值。蓝色实线是 A，橙色虚线是 B。');
        table(
          ['起始阈值', 'A · F1', 'B · F1', '变化（百分点）'],
          data.curve.map((p) => [
            bps(p.threshold_bps),
            pct(p.change.a.f1),
            pct(p.change.b.f1),
            (p.change.delta_f1 * 100).toFixed(4),
          ])
        );
      }
      title('逐文档变化');
      note('新增和丢失使用该文档内的参考序号，从 1 开始。');
      table(
        ['文档', 'A · F1', 'B · F1', '新命中', '丢失', '共同漏报', '多报 A / B'],
        r.documents.map((d) => [
          d.id,
          pct(d.change.a.f1),
          pct(d.change.b.f1),
          indexList(d.gained),
          indexList(d.lost),
          indexList(d.both_missed),
          d.extra_a.length + ' / ' + d.extra_b.length,
        ])
      );
      title('逐标签 F1');
      table(
        ['标签', 'A', 'B'],
        r.labels.map((d) => [d.label, pct(d.change.a.f1), pct(d.change.b.f1)])
      );
      break;
    }
    case 'study': {
      const b = data.benchmark,
        s = data.sample,
        d = data.review;
      note(
        data.corpus + ' · ' + b.sentences + ' 句 · ' + b.reference_tokens + ' 个参考词元 · 严格匹配。'
      );
      comparison({ ...b.movement, micro: b.micro }, b.interval, [data.models.a, data.models.b]);
      note('其中 ' + b.equal_f1_changed_hits.length + ' 句得分持平但命中项有变化。');
      if (data.sentences) {
        title('阈值对比');
        const sensitivity = el('figure', main);
        sensitivity.innerHTML = pairShape(b.curve, 10000);
        el(
          'figcaption',
          sensitivity,
          '横轴为阈值，纵轴为 F1。蓝色实线是 Jieba，橙色虚线是 PKUSEG。下表仍使用严格匹配。'
        );
        title('公开测试集逐句分数');
        const fig = el('figure', main);
        fig.append(doc.importNode(scatterPlot(data.sentences), true));
        el('figcaption', fig, '横轴为 A 的 F1，纵轴为 B 的 F1。对角线表示同分。');
        table(
          ['句子', '参考数', 'A · F1', 'B · F1', '新命中', '丢失'],
          data.sentences.map((x) => [x.id, x.gold, pct(x.a_f1), pct(x.b_f1), x.gained, x.lost])
        );
        note(
          '数据来源 · UD Chinese GSDSimp r2.19 测试集，Peng Qi、Koichi Yasuoka 等，CC BY-SA 4.0。仅附模型输出的统计。'
        );
        break;
      }
      title('独立示例 ' + s.id + ' · 不计入公开测试集');
      for (const [key, name] of [
        ['gold', '参考'],
        ['a', 'Jieba'],
        ['b', 'PKUSEG'],
      ]) {
        const lane = el('div', main, undefined, 'lane');
        el('b', lane, name + (key === 'gold' ? '' : ' ' + pct(d.change[key].f1)), 'lab');
        s[key].forEach((t, i) =>
          el(
            'span',
            lane,
            Array.from(s.text).slice(t.start, t.stop).join(''),
            key !== 'gold' && d['extra_' + key].includes(i) ? 'bad' : ''
          )
        );
      }
      break;
    }
  }
  el(
    'footer',
    main,
    'Spanmatch · 本机生成　/　' +
      (id === 'study' && !data.sentences
        ? '仅附原创演示短句。'
        : '未附输入正文。分享前请核对编号和标签。') +
      '　/　浏览器打印可保存为 PDF'
  );
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
