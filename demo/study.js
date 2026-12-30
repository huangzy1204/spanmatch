{
  const { summary, real } = samplesData;
  const bench = summary.benchmark;
  const computed = runReview(real).report;
  const selector = $('sampleIndex'),
    filter = $('studyFilter');
  let selection = 4,
    list = [];
  const percent = (n) => (n * 100).toFixed(2) + '%';
  function benchmark() {
    const out = $('benchmark'),
      table = add(out, 'modelTable', '', 'div');
    const header = add(table, 'modelLine modelHead', '', 'div');
    for (const t of ['分词模型', '精确率', '召回率', 'F1']) add(header, '', t);
    for (const [key, model] of [
      ['a', 'Jieba'],
      ['b', 'PKUSEG'],
    ]) {
      const r = bench.micro[key],
        row = add(table, 'modelLine', '', 'div');
      const name = add(row, '', '');
      add(name, 'tag ' + key, key.toUpperCase());
      name.append(model);
      for (const k of ['precision', 'recall', 'f1'])
        add(row, k === 'f1' ? 'emph' : '', percent(r[k]), 'b');
    }
    const delta = add(table, 'metricNote', '', 'div');
    add(delta, '', 'B 比 A 高 ');
    add(delta, 'pos', (bench.micro.delta_f1 * 100).toFixed(2) + ' 个百分点', 'b');
    const area = add(out, 'movement', '', 'div');
    add(area, '', '逐句变化', 'h3');
    const chart = add(area, 'movementBar', '', 'div');
    const desc = add(area, 'movementLegend', '', 'div');
    for (const [id, label, cls] of [
      ['improved', '进步', 'plus'],
      ['unchanged', '持平', 'same'],
      ['regressed', '退步', 'minus'],
    ]) {
      const count = bench.movement[id];
      const segment = add(chart, cls, '');
      segment.style.width = (count / bench.sentences) * 100 + '%';
      const txt = add(desc, cls, '');
      txt.append(label + ' ');
      add(txt, '', count, 'b');
    }
    const link = add(area, 'metricNote', '持平的 ' + bench.movement.unchanged + ' 句中，', 'p');
    const tie = add(
      link,
      'link',
      '有 ' + bench.equal_f1_changed_hits.length + ' 句命中项发生变化 ↗',
      'button'
    );
    tie.id = 'showTied';
    tie.onclick = () => {
      population.show('changed');
      $('population').scrollIntoView({ block: 'nearest' });
    };
    const interval = bench.interval;
    const note = add(
      out,
      'studyNote',
      '按句重采样 ' +
        interval.draws +
        ' 次。F1 差值的 95% 百分位区间为 [' +
        (interval.low * 100).toFixed(5) +
        ', ' +
        (interval.high * 100).toFixed(5) +
        '] 个百分点，包含零。仅凭这次结果无法断言哪一种模型普遍更好。',
      'p'
    );
    note.title = summary.models.a + ' / ' + summary.models.b;
    const curves = add(out, 'studyCurve', '', 'div');
    drawComparison(curves, bench.curve, 10000, false, null);
  }
  function details() {
    const sample = real.samples[selection],
      doc = computed.documents[selection],
      text = Array.from(sample.text);
    const tokens = $('tokens');
    tokens.replaceChildren();
    tokens.style.setProperty('--columns', text.length);
    tokens.style.setProperty('--min', Math.max(450, 152 + text.length * 31) + 'px');
    const word = (s) => text.slice(s.start, s.stop).join('');
    const words = (indices) => indices.map((i) => word(sample.gold[i])).join(' / ') || '无';
    for (const [side, name] of [
      ['gold', '参考'],
      ['a', 'Jieba'],
      ['b', 'PKUSEG'],
    ]) {
      const row = add(tokens, 'tokenRow', '', 'div');
      add(row, '', name, 'b');
      const track = add(row, 'tokenTrack', '', 'div');
      for (const [i, t] of sample[side].entries()) {
        const cls = side === 'gold' ? '' : doc['extra_' + side].includes(i) ? 'different' : 'correct';
        const el = add(track, cls, word(t));
        el.style.gridColumn = t.start + 1 + ' / ' + (t.stop + 1);
        el.title = name + ' ' + bandText(t) + (cls === 'different' ? ' · 边界不符' : '');
      }
      add(
        row,
        'tokenScore',
        side === 'gold' ? sample.gold.length + ' 词' : percent(doc.change[side].f1)
      );
    }
    const summary = $('wordChanges');
    summary.replaceChildren();
    add(summary, 'pos', 'B 新命中　' + words(doc.gained));
    add(summary, 'neg', 'B 丢失　' + words(doc.lost));
    add(summary, '', '共同漏报　' + words(doc.both_missed));
    if (sample.id === 'C05')
      add(
        summary,
        'sampleCaption',
        '两边都命中 8 个词。A 把“长江大桥”连在一起，B 把“南入口”连在一起。橙色标出与参考切分不同的词。',
        'p'
      );
    else
      add(
        summary,
        'sampleCaption',
        '橙色为边界不符的词。用同一套参考切分比较两版输出，标点也单独计分。',
        'p'
      );
    selector.value = String(selection);
    $('prevExample').disabled = selection === list[0];
    $('nextExample').disabled = selection === list.at(-1);
    $('tokens').parentNode.scrollLeft = 0;
    if (mode === 'study') ready();
  }
  function buildList() {
    list = [];
    selector.replaceChildren();
    computed.documents.forEach((d, i) => {
      const delta = d.change.delta_f1;
      const valid = {
        all: true,
        better: delta > 0,
        worse: delta < 0,
        tie: delta === 0,
        hidden: delta === 0 && (d.gained.length || d.lost.length),
      };
      if (!valid[filter.value]) return;
      list.push(i);
      selector.add(new Option(d.id + '  ' + real.samples[i].text, String(i)));
    });
    if (!list.includes(selection)) selection = list[0];
    details();
  }
  const population = studyPopulation(samplesData.scores);
  function reset() {
    filter.value = 'all';
    selection = 4;
    buildList();
    population.close();
    const sensitivity = $('benchmark').querySelector('.sensitivity');
    if (sensitivity) sensitivity.open = false;
  }
  filter.onchange = buildList;
  selector.onchange = () => {
    selection = +selector.value;
    details();
  };
  $('prevExample').onclick = () => {
    selection = list[list.indexOf(selection) - 1];
    details();
  };
  $('nextExample').onclick = () => {
    selection = list[list.indexOf(selection) + 1];
    details();
  };
  $('reviewReal').onclick = () => {
    activate('compare');
    $('useReal').click();
  };
  labs.study = {
    reset,
    report: () => ({
      mode: 'study',
      models: summary.models,
      corpus: summary.corpus,
      benchmark: bench,
      ...($('population').hidden
        ? { sample: real.samples[selection], review: computed.documents[selection] }
        : { sentences: samplesData.scores }),
    }),
  };
  benchmark();
  reset();
}
