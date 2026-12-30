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
