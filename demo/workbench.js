const $ = (id) => document.getElementById(id);
const labs = Object.create(null);
let mode = 'spans',
  statusDelay;
const span = (start, stop, label = '地点') => ({ start, stop, label });
const bandText = (r) => '[' + r.start + ', ' + r.stop + ')';
const frac = (r) =>
  r > 0.999 && r < 1 ? '>99.9%' : r > 0 && r < 0.001 ? '<0.1%' : Number((r * 100).toFixed(1)) + '%';
const bps = (t) => Number((t / 100).toFixed(2)) + '%';
const add = (parent, cls, text, tag = 'span') => {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
};
const guide = {
  spans:
    '点选任意区间或明细行定位配对。拖动阈值，或点曲线下的分界值，查看漏报和多报如何变化。自定义样本按 Unicode 码点填写，左端包含、右端不包含。图上的数值和输入框均以百分数显示。',
  evidence:
    '原文中选中一处文字，加入参考，再按行粘贴模型引用。可按「原句|紧邻前文|紧邻后文|标签」定位。空白和标点必须与原文一致。一个引用有多处候选时暂不计命中。文本框会把换行统一为 LF。',
  redaction:
    '分别输入本应隐藏和实际隐藏的范围，两个框应使用相同单位。相邻或重叠区间自动合并。选中任一处漏遮或误遮可放大附近位置。只需要坐标，请勿粘贴敏感原文。',
  compare:
    '每条数据需有 id、size、gold、a、b。支持单条 JSON、数组、带 samples 的请求，以及每行一个对象。阈值由页面控件决定。支持最多 2,000 条样本。差值按 B 减 A 计算，百分点表示两项百分数直接相减。',
  tags: '用空格或制表符分列。最后两列是参考标签与预测标签，前面可以有词元或词性。空行分隔句子，行号从 1 开始。BIO 按 IOB2 解析。BIOES 和 BILOU 需要显式结束标志。',
  imports:
    'Doccano 导入两份标注文件，按同一 ID 或唯一原文对齐。Label Studio 导入一份含标注和预测的纯文本任务文件。选择生成文件时使用的坐标单位。输出统一为 Unicode 码点，不包含输入正文。',
  study:
    '上方是公开语料上的整体结果。下方另有 24 句可逐词核对的原创样例，使用同一组真实模型。查看哪几处参考词从未命中变成命中，或从命中变成未命中。两组数据互不混用。',
};

function notify(text) {
  const el = $('status');
  el.textContent = text;
  clearTimeout(statusDelay);
  if (text)
    statusDelay = setTimeout(() => {
      el.textContent = '';
    }, 3000);
}
function ready() {
  const active = Boolean(labs[mode]?.report());
  $('save').disabled = !active;
  $('saveHtml').disabled = !active;
  notify('');
}
function activate(id, remember = true) {
  if (!Object.hasOwn(labs, id)) id = 'spans';
  const changed = mode !== id;
  mode = id;
  closeMenu();
  document.querySelectorAll('#modes button').forEach((el) => {
    const selected = el.dataset.mode === id;
    el.setAttribute('aria-pressed', String(selected));
    $(el.dataset.mode).hidden = !selected;
  });
  document.title = toolNames[id] + ' · Spanmatch';
  $('title').textContent = toolNames[id];
  if (remember && location.hash !== '#' + id) {
    try {
      history.replaceState(null, '', '#' + id);
    } catch {
      location.hash = id;
    }
  }
  if (changed) window.scrollTo(0, 0);
  ready();
}
function saveAs(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
function closeMenu() {
  $('modes').classList.remove('open');
  $('menuToggle').setAttribute('aria-expanded', 'false');
}
function startApp() {
  $('menuToggle').onclick = () => {
    const show = $('modes').classList.toggle('open');
    $('menuToggle').setAttribute('aria-expanded', String(show));
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('modes').classList.contains('open')) {
      closeMenu();
      $('menuToggle').focus();
    }
  });
  const hosted = ['http:', 'https:'].includes(location.protocol);
  $('offline').hidden = $('helpDownload').hidden = !hosted;
  document
    .querySelectorAll('#modes button')
    .forEach((el) => (el.onclick = () => activate(el.dataset.mode)));
  document
    .querySelectorAll('[data-close]')
    .forEach((el) => (el.onclick = () => $(el.dataset.close).close()));
  $('reset').onclick = () => {
    labs[mode].reset();
    activate(mode);
  };
  $('save').onclick = () => {
    const rpt = labs[mode].report();
    if (!rpt) return;
    saveAs(
      new Blob([JSON.stringify(rpt, null, 2)], { type: 'application/json' }),
      'spanmatch-' + mode + '.json'
    );
    notify(mode === 'spans' ? '已导出 JSON，文件中包含原文。' : '已导出 JSON 文件');
  };
  $('saveHtml').onclick = () => {
    const rpt = labs[mode].report();
    if (!rpt) return;
    saveAs(
      new Blob([renderReport(mode, rpt)], { type: 'text/html;charset=utf-8' }),
      'spanmatch-' + mode + '-report.html'
    );
    notify('已导出图文报告，可离线查看或打印。');
  };
  $('infoMobile').onclick =
    $('about').onclick =
    $('tips').onclick =
      () => {
        $('helpTopic').textContent = toolNames[mode];
        $('helpCopy').textContent = guide[mode];
        $('help').showModal();
      };
  $('version').onclick = $('licenses').onclick = () => $('license').showModal();
  window.addEventListener('hashchange', () => activate(location.hash.slice(1), false));
  activate(location.hash.slice(1) || 'spans', false);
}
function problem(response) {
  const [code, line, column, region] = response.detail || [];
  const side =
    { gold: '参考', predicted: '预测', annotations: '标注', predictions: '模型预测', tasks: '任务' }[
      line
    ] || '输入';
  switch (code) {
    case 'DuplicateField':
      return '第 ' + line + ' 行，第 ' + column + ' 列有重复字段。请删除重复定义后重试。';
    case 'InvalidJson':
      return '第 ' + line + ' 行附近的 JSON 格式有误。';
    case 'InvalidRecord':
      return '第 ' + line + ' 条记录格式有误。请核对字段名与数据类型。';
    case 'EmptyInput':
      return '至少需要一条记录。';
    case 'BadDocument':
      return side + '第 ' + column + ' 条缺少文本、有效 ID 或标注字段。';
    case 'DuplicateDocument':
      return side + '第 ' + column + ' 条存在重复 ID 或重复原文，无法唯一对齐。';
    case 'MissingDocument':
      return side + '文件中找不到与另一侧第 ' + column + ' 条对应的记录。';
    case 'MixedIdentifiers':
      return '部分文档没有 ID。请让所有记录都提供 ID，或全部使用唯一原文。';
    case 'TextMismatch':
      return '参考第 ' + line + ' 条和预测第 ' + column + ' 条的 ID 相同，原文不同。';
    case 'SelectOne':
      return '第 ' + column + ' 条任务需要恰好一组有效的' + side + '结果，请先选定版本。';
    case 'BadRegion':
      return side + '第 ' + column + ' 条的第 ' + region + ' 段缺少有效范围或标签。';
    case 'BadBoundary':
      return side + '第 ' + column + ' 条的第 ' + region + ' 段坐标越界或截断字符，请核对单位。';
    case 'FragmentMismatch':
      return side + '第 ' + column + ' 条的第 ' + region + ' 段与原文不符，请核对单位。';
    case 'DuplicateId':
      return '文档 ID 重复（DuplicateId）。请为每条记录指定唯一 ID。';
    case 'BadRange':
      return '第 ' + (region + 1) + ' 段坐标无效。起点须小于终点，终点不能超过文档长度。';
    case 'EmptyLabel':
      return '第 ' + (region + 1) + ' 段缺少标签。';
    case 'EmptyId':
      return '第 ' + (line + 1) + ' 条记录缺少文档 ID。';
    case 'BadSize':
      return '文档长度必须为非负整数。';
    case 'BadThreshold':
      return '阈值应在 0% 和 100% 之间。';
    default:
      return code || response.error || '请核对输入格式。';
  }
}
function runReview(req) {
  const response = JSON.parse(scoreSpans(JSON.stringify(req)));
  if (!response.ok) throw Error(problem(response));
  return response;
}
function uiMetric(parent, name, value, bad = false) {
  const el = add(parent, '', name + ' ');
  add(el, bad ? 'neg' : '', value, 'b');
}
function parseRanges(input, size, labelled = true) {
  const rows = [];
  for (const [i, raw] of input.value.split('\n').entries()) {
    const str = raw.trim();
    if (!str) continue;
    const m = str.match(/^(\d+)\s+(\d+)(?:\s+(.+))?$/u);
    if (!m || +m[1] >= +m[2] || +m[2] > size || (!labelled && m[3]))
      throw Error('第' + (i + 1) + '行区间无效，须满足 0 ≤ 起点 < 终点 ≤ ' + size + '。');
    const item = { start: +m[1], stop: +m[2] };
    if (labelled) item.label = m[3] || '证据';
    rows.push(item);
  }
  return rows;
}
function lab(id, reset, render) {
  let report = null;
  const output = $(id + 'Output'),
    warning = $(id + 'Error');
  const invalidate = (message) => {
    report = null;
    output.replaceChildren();
    warning.textContent = message;
    if (mode === id) ready();
  };
  const update = () => {
    invalidate('');
    try {
      report = render(output);
    } catch (e) {
      invalidate(e.message);
    }
    if (mode === id) ready();
  };
  const dirty = () => invalidate('内容已改变，请重新计算。');
  $(id + 'Run').onclick = update;
  $(id)
    .querySelectorAll('input:not([type=file]),textarea,select')
    .forEach((el) => el.addEventListener('input', dirty));
  labs[id] = {
    reset: () => {
      reset();
      update();
    },
    report: () => report,
    dirty,
    update,
    invalidate,
  };
  labs[id].reset();
  return labs[id];
}
