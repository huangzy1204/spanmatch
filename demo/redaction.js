{
  const lengthInput = $('domain'),
    expectedInput = $('should'),
    actualInput = $('did');
  function reset() {
    lengthInput.value = 64;
    expectedInput.value = '3 14\n10 15\n23 30\n41 57';
    actualInput.value = '3 12\n21 32\n41 46\n49 57';
  }
  function render(out) {
    if (!lengthInput.value || !lengthInput.validity.valid)
      throw Error('文档长度须为0到2147483647之间的整数。');
    const size = +lengthInput.value;
    const parse = (el, name) => {
      try {
        return parseRanges(el, size, false);
      } catch (e) {
        throw Error(name + ' · ' + e.message);
      }
    };
    const expected = parse(expectedInput, '应遮范围'),
      actual = parse(actualInput, '实遮范围');
    if (expected.length + actual.length > 6000)
      throw Error('此页面最多显示6000条原始区间。更大的列表请使用命令行。');
    const response = runReview({ mode: 'redaction', size, expected, actual });
    const { counts, covered, missed, overmasked } = response.report;
    const m = add(out, 'measure', '', 'div');
    uiMetric(m, '正确覆盖', counts.tp);
    uiMetric(m, '漏遮', counts.fn, counts.fn > 0);
    uiMetric(m, '误遮', counts.fp, counts.fp > 0);
    uiMetric(m, '应遮覆盖率', counts.tp + counts.fn ? frac(counts.recall) : '无应遮范围');
    const area = add(out, 'board', '', 'div');
    const title = add(area, 'row', '', 'div');
    add(title, '', '覆盖图', 'h2');
    const all = add(title, 'microbutton', '显示全长', 'button');
    const box = add(area, 'blanket', '', 'div');
    const scale = add(area, 'railscale', '', 'div');
    const desc = add(area, 'callout', '', 'div');
    const key = add(area, 'maskkey', '', 'div');
    for (const [style, label] of [
      ['good', '正确覆盖'],
      ['short', '漏遮'],
      ['over', '误遮'],
    ]) {
      const piece = add(key, '', '');
      add(piece, style, '', 'i');
      piece.append(label);
    }
    function zoom(lo, hi) {
      box.replaceChildren();
      scale.replaceChildren();
      for (const [name, groups] of [
        ['应遮', [[expected, 'rawrail']]],
        ['实遮', [[actual, 'rawrail']]],
        [
          '差异',
          [
            [covered, 'good'],
            [overmasked, 'over'],
            [missed, 'short'],
          ],
        ],
      ]) {
        const line = add(box, 'linebar', '', 'div');
        add(line, '', name);
        const bar = add(line, 'rail', '', 'div');
        for (const [items, style] of groups)
          for (const r of items) {
            const a = Math.max(lo, r.start),
              b = Math.min(hi, r.stop);
            if (b <= a) continue;
            const s = add(bar, style, '', 'i');
            s.title = bandText(r);
            s.style.left = (100 * (a - lo)) / (hi - lo) + '%';
            s.style.width = (100 * (b - a)) / (hi - lo) + '%';
          }
      }
      add(scale, '', lo);
      add(scale, '', hi);
      all.disabled = lo === 0 && hi === size;
      desc.textContent = size
        ? '当前显示 [' +
          lo +
          ', ' +
          hi +
          ')。点下方区间查看附近位置。窄区间以至少一像素显示，精确范围以数值为准。'
        : '空文档，没有可比较的位置。';
    }
    zoom(0, size);
    all.onclick = () => zoom(0, size);
    for (const [label, items] of [
      ['漏遮', missed],
      ['误遮', overmasked],
    ]) {
      const wrap = add(out, 'focusgroup', '', 'div');
      add(wrap, '', label + ' · ' + items.length + ' 段', 'h3');
      const group = add(wrap, 'gapgroup', '', 'div');
      if (!items.length) add(group, '', '没有' + label + '区间', 'small');
      for (const r of items) {
        const b = add(group, '', bandText(r) + ' × ' + (r.stop - r.start), 'button');
        b.onclick = () => {
          const pad = Math.max(3, r.stop - r.start);
          zoom(Math.max(0, r.start - pad), Math.min(size, r.stop + pad));
          area.scrollIntoView({ block: 'nearest' });
        };
      }
    }
    add(
      out,
      'callout',
      '报告只记录位置和统计，不会改写文件。零漏遮只表示给出的参考范围全部被覆盖，仍需核对参考范围是否完整。',
      'p'
    );
    return { mode: 'redaction', size, ...response };
  }
  lab('redaction', reset, render);
}
