// The series comes directly from threshold_curve, including thresholds that
// are less than one percentage point apart. Only the geometry is drawn here.
function chartShape(steps, cut) {
  const X = (t) => 36 + t * 0.026,
    Y = (v) => 99 - 86 * v;
  let path = 'M36 ' + Y(steps[0].counts.f1);
  for (const point of steps.slice(1)) path += ' H' + X(point.threshold_bps) + ' V' + Y(point.counts.f1);
  path += ' H296';
  const current = steps.filter((s) => s.threshold_bps <= cut).at(-1);
  const x = X(cut),
    y = Y(current.counts.f1);
  const lines = [13, 56, 99].map((yy) => '<path stroke="#dfe5ec" d="M36 ' + yy + ' H296"/>').join('');
  return (
    '<svg viewBox="0 0 304 108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    lines +
    '<g text-anchor="end" font-size="11" fill="#56677a"><text x="29" y="16">1.0</text><text x="29" y="59">0.5</text><text x="29" y="102">0</text></g>' +
    '<path d="' +
    path +
    ' V99 H36 Z" fill="#e8f0fe"/>' +
    '<path d="' +
    path +
    '" fill="none" stroke="#2059c2" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M' +
    x +
    ' 7 V100" stroke="#283c62" stroke-dasharray="3 3"/>' +
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="4.8" stroke="#fff" stroke-width="2" fill="#144ebd"/></svg>'
  );
}
function drawCurve(container, steps, cut, onSet) {
  container.replaceChildren();
  const header = add(container, 'row', '', 'div');
  add(header, '', 'F1 随阈值变化', 'h3');
  const note = add(header, 'axisReadout', bps(cut));
  const chart = add(container, 'plot', '', 'div');
  // Only numeric data and fixed markup enter this SVG.
  chart.innerHTML = chartShape(steps, cut);
  const axis = add(container, 'axis', '', 'div');
  for (const value of ['0', '25', '50', '75', '100%']) add(axis, '', value);
  function hit(e) {
    const rect = chart.getBoundingClientRect();
    return Math.round(
      Math.max(0, Math.min(1, (((e.clientX - rect.left) / rect.width) * 304 - 36) / 260)) * 10000
    );
  }
  chart.onpointermove = (e) => {
    const t = hit(e),
      point = steps.filter((s) => s.threshold_bps <= t).at(-1);
    note.textContent = bps(t) + ' · F1 ' + frac(point.counts.f1);
    chart.innerHTML = chartShape(steps, t);
  };
  chart.onpointerleave = () => {
    note.textContent = bps(cut);
    chart.innerHTML = chartShape(steps, cut);
  };
  chart.onclick = (e) => onSet(hit(e));
  const jumps = add(container, 'breakpoints', '', 'div');
  if (steps.length === 1) add(jumps, '', '当前样本的 F1 在所有阈值下相同。', 'small');
  else {
    for (const s of steps.slice(1)) {
      const b = add(jumps, '', '', 'button');
      add(b, '', bps(s.threshold_bps));
      add(b, '', s.counts.tp + ' 处命中');
      b.setAttribute('aria-label', '跳到阈值 ' + bps(s.threshold_bps) + '，' + s.counts.tp + ' 处命中');
      b.onclick = () => onSet(s.threshold_bps);
    }
  }
}

// Both step functions share the union of their exact change points. Even
// when they coincide the dashed line still leaves the other line visible.
function pairShape(points, cut) {
  const x = (t) => 43 + t * 0.0438,
    y = (v) => 135 - 119 * v;
  const labels = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (n) =>
        '<path stroke="#dfe5ec" d="M43 ' +
        y(n) +
        'H481"/>' +
        '<text x="35" y="' +
        (y(n) + 4) +
        '" text-anchor="end">' +
        n * 100 +
        '%</text>' +
        '<text x="' +
        x(n * 10000) +
        '" y="156" text-anchor="middle">' +
        n * 100 +
        '%</text>'
    )
    .join('');
  const cursor = points.filter((p) => p.threshold_bps <= cut).at(-1);
  const series = (key, color, style) => {
    let path = 'M43 ' + y(points[0].change[key].f1);
    for (const p of points.slice(1)) path += 'H' + x(p.threshold_bps) + 'V' + y(p.change[key].f1);
    return (
      '<path d="' +
      path +
      'H481" fill="none" stroke="' +
      color +
      '" stroke-width="2.7" ' +
      style +
      '/>' +
      '<circle cx="' +
      x(cut) +
      '" cy="' +
      y(cursor.change[key].f1) +
      '" r="4" stroke="' +
      color +
      '" stroke-width="2" fill="white"/>'
    );
  };
  return (
    '<svg viewBox="0 0 505 164" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="蓝色实线表示 A，橙色虚线表示 B 的 F1">' +
    '<g font-size="12" fill="#50647e">' +
    labels +
    '</g>' +
    '<path d="M' +
    x(cut) +
    ' 7 V139" stroke="#667589" stroke-dasharray="3 4"/>' +
    series('a', '#1857be', '') +
    series('b', '#bd4f11', 'stroke-dasharray="6 3"') +
    '</svg>'
  );
}

function drawComparison(parent, points, cut, expanded, onChange) {
  const box = add(parent, 'sensitivity', '', 'details');
  const title = add(box, '', '对比不同阈值下的 F1', 'summary');
  if (!points) {
    add(box, 'callout', '样本配对规模较大，请在命令行用 comparison_curve 模式计算完整曲线。', 'p');
    return;
  }
  add(title, '', points.length + ' 个计分区间', 'small');
  const grid = add(box, 'pairCurve', '', 'div');
  const left = add(grid, '', '', 'div'),
    legend = add(left, 'pairLegend', '', 'div');
  add(legend, 'legendA', 'A');
  add(legend, 'legendB', 'B');
  const cursor = add(legend, '', '');
  const plot = add(left, 'pairPlot', '', 'div');
  function paint(t) {
    const { change } = points.filter((p) => p.threshold_bps <= t).at(-1);
    cursor.textContent = '阈值 ' + bps(t) + '　A ' + frac(change.a.f1) + '　B ' + frac(change.b.f1);
    plot.innerHTML = pairShape(points, t);
  }
  function threshold(event) {
    const rect = plot.getBoundingClientRect();
    return Math.round(
      10000 * Math.min(1, Math.max(0, (((event.clientX - rect.left) / rect.width) * 505 - 43) / 438))
    );
  }
  const right = add(grid, 'thresholdOptions', '', 'div');
  const select = (threshold) => {
    if (onChange) onChange(threshold);
    else {
      cut = threshold;
      paint(cut);
    }
  };
  add(
    right,
    '',
    onChange ? '起始阈值　·　点选后重新评测' : '点选查看曲线，表格保留严格匹配结果',
    'small'
  );
  for (const p of points) {
    const b = add(right, '', '', 'button');
    add(b, '', bps(p.threshold_bps));
    add(b, '', 'A ' + frac(p.change.a.f1));
    add(b, '', 'B ' + frac(p.change.b.f1));
    b.onclick = () => select(p.threshold_bps);
  }
  plot.onpointermove = (e) => paint(threshold(e));
  plot.onpointerleave = () => paint(cut);
  plot.onclick = (e) => select(threshold(e));
  paint(cut);
  box.open = expanded;
}
