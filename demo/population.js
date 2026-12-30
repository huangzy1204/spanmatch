// Only measured scores and counts are embedded. Both the static printout
// and the interactive view draw from the same per-sentence statistics.
function scatterPlot(rows, pick) {
  const node = (parent, kind, attrs, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', kind);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text !== undefined) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  };
  const svg = node(null, 'svg', {
    viewBox: '0 0 346 322',
    role: 'img',
    'aria-label': '横轴 Jieba，纵轴 PKUSEG，按句子比较 F1',
  });
  const X = (f) => 40 + 274 * f,
    Y = (f) => 283 - 258 * f;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const x = X(t),
      y = Y(t);
    node(svg, 'path', { d: 'M40 ' + y + 'H314M' + x + ' 25V283', stroke: '#dbe3ed', fill: 'none' });
    node(
      svg,
      'text',
      { x: 33, y: y + 4, fill: '#5a687b', 'font-size': 11, 'text-anchor': 'end' },
      t * 100 + '%'
    );
    node(
      svg,
      'text',
      { x, y: 299, fill: '#5a687b', 'font-size': 11, 'text-anchor': 'middle' },
      t * 100 + '%'
    );
  }
  node(svg, 'path', { d: 'M40 283L314 25', stroke: '#8494ab', 'stroke-dasharray': '4 3' });
  node(svg, 'text', { x: 40, y: 13, 'font-size': 12, fill: '#334868' }, 'B  /  PKUSEG');
  node(
    svg,
    'text',
    { x: 315, y: 319, 'text-anchor': 'end', 'font-size': 12, fill: '#334868' },
    'A  /  Jieba'
  );
  for (const [i, r] of rows.entries()) {
    const color = r.b_f1 > r.a_f1 ? '#137763' : r.a_f1 > r.b_f1 ? '#bc4f10' : '#4065a1';
    const point = node(svg, 'circle', {
      cx: X(r.a_f1),
      cy: Y(r.b_f1),
      r: 3.35,
      fill: color,
      opacity: 0.63,
    });
    if (pick) {
      node(point, 'title', {}, r.id + ' · ' + frac(r.a_f1) + ' → ' + frac(r.b_f1));
      point.style.cursor = 'pointer';
      point.onclick = () => pick(i);
    }
  }
  if (pick)
    node(svg, 'circle', {
      class: 'focusDot',
      r: 6.5,
      fill: 'none',
      stroke: '#142c45',
      'stroke-width': 1.8,
      'pointer-events': 'none',
    });
  return svg;
}

function studyPopulation(records) {
  const filter = $('popFilter'),
    order = $('popOrder'),
    field = $('popFind');
  const box = $('scoreTable'),
    chart = $('scatter'),
    nav = $('popPages');
  const size = 8,
    delta = (s) => s.b_f1 - s.a_f1;
  let rows = [],
    selected = 0;
  function choose(index) {
    selected = index;
    const item = rows[selected];
    const detail = $('popDetail');
    detail.replaceChildren();
    const marker = chart.querySelector('.focusDot');
    if (!item) {
      marker.remove();
      return;
    }
    marker.setAttribute('cx', 40 + 274 * item.a_f1);
    marker.setAttribute('cy', 283 - 258 * item.b_f1);
    box
      .querySelectorAll('button')
      .forEach((btn) => btn.setAttribute('aria-pressed', String(+btn.dataset.index === index)));
    add(detail, '', item.id, 'b');
    add(detail, '', '参考 ' + item.gold + ' 词');
    for (const [name, key] of [
      ['A', 'a'],
      ['B', 'b'],
    ]) {
      const tp = item[key + '_tp'],
        fp = item[key + '_fp'];
      add(detail, '', name + '　命中 ' + tp + ' · 多报 ' + fp + ' · 漏报 ' + (item.gold - tp));
    }
    add(detail, 'pos', '新命中 ' + item.gained);
    add(detail, 'neg', '丢失 ' + item.lost);
  }
  function display(index) {
    const start = Math.floor(index / size) * size;
    box.replaceChildren();
    nav.replaceChildren();
    const header = add(box, 'scoreRow heading', '', 'div');
    for (const name of ['句子', 'A · F1', 'B · F1', '新命中', '丢失']) add(header, '', name);
    if (!rows.length) add(box, 'callout', '没有符合条件的句子。', 'p');
    for (const [n, r] of rows.slice(start, start + size).entries()) {
      const row = add(box, 'scoreRow', '', 'button');
      row.dataset.index = start + n;
      add(row, '', r.id);
      add(row, '', frac(r.a_f1));
      add(row, delta(r) > 0 ? 'pos' : delta(r) < 0 ? 'neg' : '', frac(r.b_f1));
      add(row, '', r.gained);
      add(row, '', r.lost);
      row.onclick = () => choose(start + n);
    }
    if (rows.length > size) {
      const prev = add(nav, 'microbutton', '上一页', 'button');
      prev.disabled = start === 0;
      prev.onclick = () => display(start - size);
      add(nav, '', start + 1 + '–' + Math.min(rows.length, start + size) + ' / ' + rows.length);
      const next = add(nav, 'microbutton', '下一页', 'button');
      next.disabled = start + size >= rows.length;
      next.onclick = () => display(start + size);
    }
    choose(index);
  }
  function render() {
    const f = filter.value;
    rows = records.filter(
      (s) =>
        s.id.includes(field.value.trim()) &&
        (f === 'all' ||
          (f === 'loss' && delta(s) < 0) ||
          (f === 'gain' && delta(s) > 0) ||
          (f === 'tied' && delta(s) === 0) ||
          (f === 'changed' && delta(s) === 0 && (s.gained || s.lost)))
    );
    if (order.value === 'loss') rows.sort((a, b) => delta(a) - delta(b));
    if (order.value === 'gain') rows.sort((a, b) => delta(b) - delta(a));
    if (order.value === 'lost') rows.sort((a, b) => b.lost - a.lost);
    chart.replaceChildren(scatterPlot(rows, display));
    display(0);
  }
  function view(all) {
    $('population').hidden = !all;
    $('originals').hidden = $('reviewReal').hidden = all;
    $('studySamples').setAttribute('aria-pressed', String(!all));
    $('studyAll').setAttribute('aria-pressed', String(all));
  }
  function show(kind) {
    view(true);
    filter.value = kind;
    field.value = '';
    order.value = 'input';
    render();
  }
  filter.onchange = order.onchange = field.oninput = render;
  $('studyAll').onclick = () => show('all');
  $('studySamples').onclick = () => view(false);
  return { show, close: () => view(false) };
}
