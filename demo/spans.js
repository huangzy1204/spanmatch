{
  const samples = [
    {
      text: '广州图书馆东门入口',
      gold: [span(0, 5), span(5, 9)],
      predicted: [span(0, 9), span(0, 2)],
      t: 40,
    },
    {
      text: '周六到珠海看日出',
      gold: [span(0, 2, '日期'), span(3, 5)],
      predicted: [span(3, 5), span(3, 5), span(0, 2, '日期')],
      t: 100,
    },
    {
      text: '小宁去苏州听评弹',
      gold: [span(0, 2, '人名'), span(3, 5), span(6, 8, '曲艺')],
      predicted: [span(0, 2), span(3, 5), span(6, 8, '曲艺')],
      t: 50,
    },
  ];
  let sample,
    index,
    snapshot,
    curve,
    focused = '',
    defaultTip;
  function choose(i) {
    index = i;
    if (i >= 0) sample = samples[i];
    $('edit').lastChild.textContent = i === -1 ? ' 编辑自定义' : ' 编辑标注';
    $('ruler').parentNode.scrollLeft = 0;
    curve = runReview({ mode: 'curve', documents: [documentOf()] }).report;
    update(Math.round(sample.t * 100));
  }
  function documentOf() {
    return {
      id: 'preview',
      size: Array.from(sample.text).length,
      gold: sample.gold,
      predicted: sample.predicted,
    };
  }
  function highlight(key) {
    focused = focused === key ? '' : key;
    const chosen = [];
    $('spans')
      .querySelectorAll('[data-pick]')
      .forEach((el) => {
        const yes = el.dataset.pick === focused;
        el.classList.toggle(el.classList.contains('rec') ? 'mark' : 'active', yes);
        el.classList.toggle('muted', !!focused && !yes && el.classList.contains('pill'));
        el.setAttribute('aria-pressed', String(yes));
        if (yes && el.classList.contains('pill')) chosen.push(el);
      });
    const cells = $('ruler').querySelectorAll('.letter');
    cells.forEach((el, i) => {
      const count = chosen.filter(
        (b) => i >= Number(b.dataset.start) && i < Number(b.dataset.stop)
      ).length;
      el.classList.toggle('common', count === 2);
      el.classList.toggle('only', count === 1);
    });
    const h = snapshot.report.documents[0].hits.find((row) => 'g' + row.gold === focused);
    $('tip').textContent = h
      ? '交集 ' +
        h.overlap +
        ' 字，合并范围 ' +
        h.union_size +
        ' 字。交并比为 ' +
        h.overlap +
        ' / ' +
        h.union_size +
        ' = ' +
        frac(h.overlap / h.union_size) +
        '。'
      : defaultTip;
    if (chosen.length) {
      const scroller = $('ruler').parentNode;
      const center =
        chosen.reduce((v, b) => v + (+b.dataset.start + +b.dataset.stop) / 2, 0) / chosen.length;
      scroller.scrollLeft = (center / cells.length) * scroller.scrollWidth - scroller.clientWidth / 2;
    }
  }
  function pickable(el, pair) {
    el.dataset.pick = pair;
    el.setAttribute('aria-pressed', 'false');
    el.onclick = () => highlight(pair);
    if (el.tagName !== 'BUTTON') {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.onkeydown = (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          highlight(pair);
        }
      };
    }
  }
  function update(cut) {
    const payload = { threshold_bps: cut, documents: [documentOf()] };
    const text = Array.from(sample.text),
      size = text.length;
    const { report } = runReview(payload),
      r = report.documents[0];
    snapshot = { text: sample.text, unit: 'Unicode scalar', ...payload, report, curve };
    focused = '';
    notify('');
    $('threshold').value = cut / 100;
    $('pct').value = cut / 100;
    $('threshold').setAttribute('aria-valuetext', bps(cut));
    $('threshold').style.setProperty('--at', bps(cut));
    $('length').textContent = size + ' 个码点';
    $('matchCount').textContent =
      r.hits.length + ' 对命中  /  ' + r.missed.length + ' 漏报  /  ' + r.extra.length + ' 多报';
    document
      .querySelectorAll('[data-case]')
      .forEach((el) => el.setAttribute('aria-pressed', String(+el.dataset.case === index)));
    document
      .querySelectorAll('[data-jump]')
      .forEach((el) => el.setAttribute('aria-pressed', String(+el.dataset.jump * 100 === cut)));
    for (const a of ['tp', 'fp', 'fn']) $(a).textContent = r.counts[a];
    for (const a of ['precision', 'recall', 'f1']) $(a).textContent = frac(r.counts[a]);
    const box = $('ruler');
    box.replaceChildren();
    box.style.setProperty('--n', size);
    box.style.setProperty('--ruler', size * (size <= 9 ? 29 : 37) + 'px');
    function tracks(arr, side) {
      const ends = [],
        lanes = [];
      const order = arr
        .map((s, i) => ({ s, i }))
        .sort((a, b) => a.s.start - b.s.start || b.s.stop - a.s.stop || a.i - b.i);
      for (const { s, i } of order) {
        let l = ends.findIndex((k) => k <= s.start);
        if (l < 0) {
          l = ends.length;
          lanes.push(add(box, 'lane track', '', 'div'));
        }
        ends[l] = s.stop;
        const hit = r.hits.find((h) => (side === 'a' ? h.gold : h.predicted) === i);
        const id = (side === 'a' ? 'G' : 'P') + (i + 1);
        const bar = add(lanes[l], 'pill ' + side + (hit ? '' : ' unused'), '', 'button');
        bar.style.gridColumn = s.start + 1 + ' / ' + (s.stop + 1);
        bar.dataset.start = s.start;
        bar.dataset.stop = s.stop;
        const title =
          id + ' ' + s.label + ' ' + bandText(s) + ' ' + text.slice(s.start, s.stop).join('');
        bar.title = title;
        bar.setAttribute('aria-label', title);
        add(bar, '', id, 'b');
        if (s.stop - s.start >= 2) add(bar, '', s.label, 'i');
        pickable(bar, hit ? 'g' + hit.gold : (side === 'a' ? 'g' : 'p') + i);
      }
      if (!arr.length)
        add(box, 'emptyTrack', side === 'a' ? '未填写参考区间' : '未填写预测区间', 'div');
    }
    const ticks = add(box, 'ticks', '', 'div');
    for (let i = 0; i <= size; i++) {
      const b = add(ticks, '', i, 'b');
      b.style.left = (i * 100) / size + '%';
    }
    tracks(sample.gold, 'a');
    const letters = add(box, 'lane letters', '', 'div');
    for (const c of text) add(letters, 'letter', c);
    tracks(sample.predicted, 'b');
    const result = $('result');
    result.replaceChildren();
    function record(g, p, h) {
      const row = add(result, 'rec', '', 'div');
      function cell(n, side) {
        const target = add(row, 'piece', '');
        if (n === null) {
          target.textContent = '—';
          return;
        }
        const s = (side === 'a' ? sample.gold : sample.predicted)[n];
        add(target, 'tag ' + side, (side === 'a' ? 'G' : 'P') + (n + 1));
        const value = add(target, 'word', text.slice(s.start, s.stop).join(''));
        add(value, '', s.label, 'em');
        add(value, 'coords', bandText(s));
      }
      cell(g, 'a');
      cell(p, 'b');
      const value = add(row, 'value', h ? frac(h.overlap / h.union_size) : '—');
      if (h) {
        const rule = add(value, 'rule', '');
        add(rule, '', '').style.width = (100 * h.overlap) / h.union_size + '%';
      }
      add(row, h ? 'out' : 'out bad', h ? '命中' : g === null ? '多报' : '漏报');
      pickable(row, g === null ? 'p' + p : 'g' + g);
    }
    sample.gold.forEach((s, i) => {
      const h = r.hits.find((o) => o.gold === i);
      record(i, h ? h.predicted : null, h);
    });
    r.extra.forEach((i) => record(null, i, null));
    if (!result.children.length) add(result, 'caption', '两侧都没有标注。', 'p');
    const tips = [
      cut <= 4000
        ? '短预测“广州”配给“广州图书馆”，长预测就能配给“东门入口”。'
        : cut <= 5555
          ? '“广州”与第一段只重叠 40%。当前仅剩长预测能命中。'
          : '最高交并比为 5 / 9，当前没有符合条件的配对。',
      '两条“珠海”预测都指向同一处，第二条计为多报。',
      '“小宁”的位置一致，但人名被标成了地点。该处同时计入漏报和多报。',
    ];
    defaultTip = tips[index] || '点明细行可定位对应区间，深色字符表示两侧的交集。';
    $('tip').textContent = defaultTip;
    drawCurve($('curve'), curve, cut, update);
    if (mode === 'spans') ready();
  }
  document
    .querySelectorAll('[data-case]')
    .forEach((el) => (el.onclick = () => choose(+el.dataset.case)));
  document
    .querySelectorAll('[data-jump]')
    .forEach((el) => (el.onclick = () => update(+el.dataset.jump * 100)));
  $('threshold').oninput = () => update(Math.round(+$('threshold').value * 100));
  $('pct').onchange = () => {
    if ($('pct').value === '' || !$('pct').validity.valid) {
      $('pct').value = snapshot.threshold_bps / 100;
      notify('可输入 0 到 100，最多两位小数。');
      return;
    }
    update(Math.round(+$('pct').value * 100));
  };
  $('pct').onkeydown = (e) => {
    if (e.key === 'Enter') $('pct').blur();
  };
  const original = $('source');
  function selection() {
    const { value, selectionStart: a, selectionEnd: b } = original;
    if (a === b) return null;
    // Browser selections count UTF-16 units. Reject a boundary through
    // the middle of a surrogate pair before converting the two offsets.
    for (const at of [a, b]) {
      const unit = value.charCodeAt(at);
      if (unit >= 0xdc00 && unit <= 0xdfff) return null;
    }
    return { start: Array.from(value.slice(0, a)).length, stop: Array.from(value.slice(0, b)).length };
  }
  function updateSelection() {
    const range = selection();
    $('selectedRange').textContent = range ? '选中 ' + bandText(range) : '';
  }
  for (const evt of ['select', 'keyup', 'pointerup', 'blur'])
    original.addEventListener(evt, updateSelection);
  original.oninput = () => {
    $('len').textContent = Array.from(original.value).length + ' / 80 个码点，首字从 0 开始。';
    $('selectedRange').textContent = '';
    $('err').textContent = '';
  };
  function append(id) {
    const range = selection(),
      label = $('spanLabel').value.trim();
    if (!range) {
      $('err').textContent = '请先在原文中选中完整的字或词。';
      return;
    }
    if (!label || Array.from(label).length > 24) {
      $('err').textContent = '标签应为 1 至 24 个字。';
      return;
    }
    const rows = $(id)
      .value.split('\n')
      .filter((row) => row.trim());
    if (rows.length >= 40) {
      $('err').textContent = '此栏最多可填写 40 条标注。';
      return;
    }
    rows.push(range.start + ' ' + range.stop + ' ' + label);
    $(id).value = rows.join('\n');
    $('err').textContent = '';
    $('selectedRange').textContent = bandText(range) + ' 已加入' + (id === 'gold' ? '参考' : '预测');
  }
  $('addReference').onclick = () => append('gold');
  $('addPrediction').onclick = () => append('pred');
  $('clearBoth').onclick = () => {
    $('gold').value = '';
    $('pred').value = '';
    $('err').textContent = '';
  };
  $('edit').onclick = () => {
    $('spanLabel').value = '地点';
    $('source').value = sample.text;
    $('source').oninput();
    const lines = (a) => a.map((s) => [s.start, s.stop, s.label].join(' ')).join('\n');
    $('gold').value = lines(sample.gold);
    $('pred').value = lines(sample.predicted);
    $('err').textContent = '';
    $('editor').showModal();
  };
  $('cancel').onclick = () => $('editor').close();
  $('form').onsubmit = (e) => {
    e.preventDefault();
    try {
      const text = $('source').value,
        n = Array.from(text).length;
      if (!text.trim() || n > 80) throw Error('请输入 1 至 80 个码点，不能全为空白。');
      const parse = (id, name) => {
        const a = [];
        $(id)
          .value.split('\n')
          .forEach((line, i) => {
            if (!line.trim()) return;
            const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/u);
            if (!m || +m[1] >= +m[2] || +m[2] > n || Array.from(m[3]).length > 24)
              throw Error(
                name + '第' + (i + 1) + '行无效。应满足 0 ≤ 起点 < 终点 ≤ ' + n + '，标签不超过24字。'
              );
            a.push(span(+m[1], +m[2], m[3]));
          });
        if (a.length > 40) throw Error(name + '最多40行。');
        return a;
      };
      sample = {
        text,
        gold: parse('gold', '参考标注'),
        predicted: parse('pred', '模型预测'),
        t: Number($('threshold').value),
      };
      choose(-1);
      $('editor').close();
    } catch (e) {
      $('err').textContent = e.message;
    }
  };
  labs.spans = { reset: () => choose(0), report: () => snapshot };
  choose(0);
}
