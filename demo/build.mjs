// Build the static demo after: moon build --target js --release
import { readFileSync, writeFileSync } from 'node:fs';
const read = (file) => readFileSync(file, 'utf8');
const modes = [
  ['spans', '区间配对', 'align'],
  ['evidence', '引文核对', 'quote'],
  ['redaction', '脱敏检查', 'mask'],
  ['compare', '模型对比', 'compare'],
  ['tags', '实体识别', 'tag'],
  ['imports', '标注导入', 'upload'],
  ['study', '分词实测', 'scope'],
];
const icons = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  align: 'M4 5v4h11V5M9 19v-4h11v4M6 12h12',
  quote: 'M4 6h6v7l-4 5H4l3-5H4zM14 6h6v7l-4 5h-2l3-5h-3z',
  mask: 'M3 6h13M3 10h18v4H3zM3 18h10',
  compare: 'M12 3v18M8 6H3v12h5M16 6h5v12h-5M6 12h2m8 0h2',
  tag: 'M3 4h9l9 9-8 8-10-10ZM8 8h.5v.5H8z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  scope: 'M3 3v17h18M7 16v-5m5 5V6m5 10V9',
  book: 'M5 20H19V4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2M4 18a2 2 0 0 1 2-2h13M8 8h7',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  shield: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6zM9 12l2 2 4-4',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.3 9.1a2.8 2.8 0 1 1 4.3 2.4c-1 .6-1.6.9-1.6 2.2M12 17v-.4',
  reset: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
  pencil: 'M4 20l4-1 12-12-3-3L5 16zM14 7l3 3M13 20h7',
  json: 'M9 4H7c-2 0-1 6-2 7l-2 1 2 1c1 1 0 7 2 7h2M15 4h2c2 0 1 6 2 7l2 1-2 1c-1 1 0 7-2 7h-2',
  close: 'M6 6l12 12M6 18 18 6',
  external: 'M6 18 18 6M6 6h12v12',
  swap: 'M4 8h16l-4-4m4 12H4l4 4',
  file: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h5',
  search: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0m-2 5 6 6',
};
const version = /^version = "([^"]+)"/m.exec(read('moon.mod'))[1];
const literal = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
const [columns, ...rows] = read('example/segmenter-scores.tsv')
  .trim()
  .split(/\r?\n/)
  .map((row) => row.split('\t'));
const scores = rows.map((row) =>
  Object.fromEntries(columns.map((key, i) => [key, i ? Number(row[i]) : row[i]]))
);
if (
  scores.length !== 500 ||
  scores.some((row) => !(row.a_f1 >= 0 && row.a_f1 <= 1 && row.b_f1 >= 0 && row.b_f1 <= 1))
)
  throw Error('Missing benchmark results');
const fixtures = {
  scores,
  real: JSON.parse(read('example/segmentation.json')),
  summary: JSON.parse(read('example/segmenters.json')),
  gold: read('example/doccano-gold.jsonl').trim(),
  predicted: read('example/doccano-predicted.jsonl').trim(),
  tasks: read('example/label-studio.json').trim(),
};
const icon = (id) => {
  if (!(id in icons)) throw Error('Unknown icon ' + id);
  return (
    '<svg class="icon i-' +
    id +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="' +
    icons[id] +
    '"/></svg>'
  );
};
let js = read('_build/js/release/build/cmd/webapi/webapi.js');
const end = /export\s*\{\s*([\w$]+)\s+as\s+scoreSpans\s*\}\s*;?\s*$/;
if (!end.test(js) || /<\/script/i.test(js)) throw Error('Check ESM wrapper before embedding');
js = js.replace(end, 'return $1;');
const notices = ['LICENSE', 'NOTICE']
  .map((p) => read(p).replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .join('\n');
const code = ['workbench', 'charts', 'population', ...modes.map(([id]) => id), 'report']
  .map((id) => read('demo/' + id + '.js'))
  .join('\n');
if (/<\/script/i.test(code)) throw Error('Unescaped script terminator');
const markup = modes
  .map(
    ([id, label, kind]) =>
      (id === 'spans'
        ? '<div class="navLabel">评测工具</div>'
        : id === 'study'
          ? '<div class="navLabel">模型案例</div>'
          : '') +
      '<button data-mode="' +
      id +
      '">' +
      icon(kind) +
      label +
      '</button>'
  )
  .join('');
const page = read('demo/page.html')
  .replace('<!-- modes -->', () => markup)
  .replace('<!-- workspaces -->', () => modes.map(([id]) => read('demo/' + id + '.html')).join('\n'))
  .replaceAll('@@VERSION', version)
  .replace(/@@([a-z]+)/g, (_, name) => icon(name))
  .replace('<!-- notices -->', () => notices)
  .replace('/* styles */', () =>
    ['base', 'spans', 'workbench', 'study'].map((id) => read('demo/' + id + '.css')).join('\n')
  )
  .replace('/* examples */', () => literal(fixtures))
  .replace('/* names */', () => literal(Object.fromEntries(modes.map(([id, name]) => [id, name]))))
  .replace('/* compiled module */', () => js)
  .replace('/* scripts */', () => code + '\nstartApp();');
writeFileSync('demo/index.html', page);
