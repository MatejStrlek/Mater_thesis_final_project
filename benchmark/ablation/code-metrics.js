/**
 * RQ3: what each variant, and each step between variants, costs in code.
 * Measures the standalone suites from standalone/build.js. Definitions are in
 * docs/article/PROTOCOL.md, amendment 2.
 *
 *   node benchmark/ablation/code-metrics.js [results dir with runs.jsonl]
 *
 * writes code-metrics.json and code-metrics.md to the results directory.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { VARIANTS, build, SELENIUM_DIR } = require('./standalone/build');
const ts = require(path.join(SELENIUM_DIR, 'node_modules/typescript'));

const OUT = path.resolve(process.argv[2] ?? path.join(__dirname, 'results/batch-b-local'));
const STEPS = [['S0', 'S1'], ['S1', 'S2'], ['S2', 'S3'], ['P2', 'P1'], ['P1', 'P0'], ['P3', 'P0']];

const K = ts.SyntaxKind;
const DECISIONS = new Set([K.IfStatement, K.ConditionalExpression, K.ForStatement, K.ForInStatement, K.ForOfStatement,
  K.WhileStatement, K.DoStatement, K.CaseClause, K.CatchClause]);
const LOGICAL = new Set([K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken]);
const LABEL_HELPERS = new Set(['findByLabel', 'fillByLabel', 'setValueByLabel', 'selectByLabel']);

const parse = (name, text) => ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);

function visit(node, fn) {
  fn(node);
  ts.forEachChild(node, (child) => visit(child, fn));
}

/** Every token of the file; comments are not tokens. */
function tokens(source) {
  const found = [];
  (function walk(node) {
    if (node.kind >= K.FirstJSDocNode && node.kind <= K.LastJSDocNode) return;
    const children = node.getChildren(source);
    if (children.length) children.forEach(walk);
    else if (node.kind !== K.EndOfFileToken && node.getWidth(source) > 0) found.push(node);
  })(source);
  return found;
}

/** Lines that hold at least one token (a multi-line string counts in full). */
function codeLines(source) {
  const lines = new Set();
  for (const token of tokens(source)) {
    const first = source.getLineAndCharacterOfPosition(token.getStart(source)).line;
    const last = source.getLineAndCharacterOfPosition(token.getEnd()).line;
    for (let i = first; i <= last; i++) lines.add(i);
  }
  return [...lines].sort((a, b) => a - b);
}

function locatorKind(call) {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const method = callee.name.text;
  const selector = call.arguments[0]?.getText() ?? '';
  if (callee.expression.getText() === 'By') {
    if (method === 'xpath') return 'xpath';
    return selector.includes('data-testid') ? 'testid' : 'css';
  }
  if (method === 'getByTestId') return 'testid';
  if (method.startsWith('getBy')) return 'user-facing';
  if (method === 'locator') return selector.includes('data-testid') ? 'testid' : /xpath=|^['"`]\/\//.test(selector) ? 'xpath' : 'css';
  return undefined;
}

function measureFile(name, text) {
  const source = parse(name, text);
  const m = { sloc: codeLines(source).length, tokens: tokens(source).length, functions: 0, decisions: 0, locators: 0, labelCalls: 0, kinds: {} };
  visit(source, (node) => {
    if (ts.isFunctionLike(node) && node.body) m.functions++;
    if (DECISIONS.has(node.kind)) m.decisions++;
    if (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind)) m.decisions++;
    if (!ts.isCallExpression(node)) return;
    const kind = locatorKind(node);
    if (kind) {
      m.locators++;
      m.kinds[kind] = (m.kinds[kind] ?? 0) + 1;
    }
    if (ts.isPropertyAccessExpression(node.expression) && LABEL_HELPERS.has(node.expression.name.text)) m.labelCalls++;
  });
  return m;
}

const area = (name) => (/\.json$|config\.ts$/.test(name) ? 'config' : /^(tests|pages)\//.test(name) ? name.split('/')[0] : 'support');

function add(total, m) {
  for (const key of ['sloc', 'tokens', 'functions', 'decisions', 'locators', 'labelCalls']) total[key] = (total[key] ?? 0) + m[key];
  total.kinds ??= {};
  for (const [kind, n] of Object.entries(m.kinds)) total.kinds[kind] = (total.kinds[kind] ?? 0) + n;
  return total;
}

function measure(files) {
  const areas = {};
  const total = {};
  for (const [name, text] of Object.entries(files)) {
    const m = measureFile(name, text);
    add((areas[area(name)] ??= {}), m);
    add(total, m);
  }
  return { files: Object.keys(files).length, ...total, areas };
}

/**
 * Removes class methods, top-level declarations and properties of exported
 * lookup objects that no other code names, until none is left: the Playwright
 * suite also serves specs outside this study, so it carries some.
 */
function withoutUnused(files) {
  const kept = { ...files };
  const removed = [];
  for (;;) {
    const names = new Map();
    const sources = Object.entries(kept).filter(([n]) => n.endsWith('.ts')).map(([n, text]) => parse(n, text));
    for (const s of sources) {
      visit(s, (node) => {
        if (ts.isIdentifier(node) || ts.isStringLiteral(node)) names.set(node.text, (names.get(node.text) ?? 0) + 1);
      });
    }
    let changed = false;
    for (const s of sources) {
      const unused = [];
      const check = (node, nameNode) => {
        if (nameNode && ts.isIdentifier(nameNode) && names.get(nameNode.text) === 1) unused.push([node, nameNode.text]);
      };
      for (const statement of s.statements) {
        if (ts.isClassDeclaration(statement)) statement.members.filter(ts.isMethodDeclaration).forEach((m) => check(m, m.name));
        if (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
          check(statement, statement.name);
        }
        if (s.fileName === 'utils/test-data.ts' && ts.isVariableStatement(statement)) {
          const [declaration] = statement.declarationList.declarations;
          check(statement, declaration.name);
          let init = declaration.initializer;
          if (init && ts.isAsExpression(init)) init = init.expression;
          if (init && ts.isObjectLiteralExpression(init) && names.get(declaration.name.text) > 1) {
            // Counted per object, since course.x and courseId.x share names.
            const used = new RegExp(`\\b${declaration.name.text}(\\.(\\w+)|\\[)`, 'g');
            const text = Object.values(kept).join('\n');
            const members = new Set([...text.matchAll(used)].map((x) => x[2] ?? '[]'));
            if (!members.has('[]')) {
              for (const p of init.properties) if (!members.has(p.name.getText())) unused.push([p, `${declaration.name.text}.${p.name.getText()}`]);
            }
          }
        }
      }
      if (!unused.length) continue;
      let text = kept[s.fileName];
      for (const [node, name] of unused.sort((a, b) => b[0].pos - a[0].pos)) {
        const comma = ts.isPropertyAssignment(node) && text[node.end] === ',' ? 1 : 0;
        text = text.slice(0, node.getFullStart()) + text.slice(node.end + comma);
        removed.push(`${s.fileName}: ${name}`);
      }
      kept[s.fileName] = text;
      changed = true;
    }
    if (!changed) return { files: kept, removed };
  }
}

/** Added and removed code lines and changed files, ignoring comments and blank lines. */
function diff(from, to) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'variant-diff-'));
  const strip = (name, text) => {
    const source = parse(name, text);
    const comments = text.split('\n');
    return codeLines(source).map((i) => comments[i].trimEnd()).join('\n') + '\n';
  };
  for (const [side, files] of [['a', from], ['b', to]]) {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, side, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, side, name), strip(name, text));
    }
  }
  const { stdout } = spawnSync('git', ['diff', '--no-index', '--no-renames', '--numstat', 'a', 'b'], { cwd: dir, encoding: 'utf-8' });
  fs.rmSync(dir, { recursive: true });
  const rows = stdout.trim().split('\n').filter(Boolean).map((l) => l.split('\t').map(Number));
  return { files: rows.length, added: rows.reduce((s, r) => s + r[0], 0), removed: rows.reduce((s, r) => s + r[1], 0) };
}

const median = (values) => {
  const v = [...values].sort((a, b) => a - b);
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2;
};

const files = Object.fromEntries(VARIANTS.map((v) => [v, build(v)]));
const runs = fs.readFileSync(path.join(OUT, 'runs.jsonl'), 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
const time = Object.fromEntries(VARIANTS.map((v) => [v, median(runs.filter((r) => r.variant === v).map((r) => r.wallMs / 1000))]));

const variants = {};
for (const v of VARIANTS) {
  const used = withoutUnused(files[v]);
  variants[v] = { ...measure(files[v]), usedOnly: measure(used.files), unused: used.removed };
}
const steps = STEPS.map(([from, to]) => {
  const d = diff(files[from], files[to]);
  const delta = (key) => variants[to][key] - variants[from][key];
  return { from, to, ...d, sloc: delta('sloc'), tokens: delta('tokens'), complexity: delta('functions') + delta('decisions'), locators: delta('locators'), savedSeconds: time[from] - time[to] };
});

const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const AREAS = ['tests', 'pages', 'support', 'config'];
const KINDS = ['testid', 'user-facing', 'css', 'xpath'];

const markdown = `# Code metrics

Generated by \`benchmark/ablation/code-metrics.js\`. Same 42 tests in every variant.

## Size and complexity

${table(['Variant', 'Files', 'SLOC', 'Tokens', 'Functions', 'Decision points', 'Cyclomatic (sum)', 'SLOC, used code only', 'Tokens, used code only'],
    VARIANTS.map((v) => { const m = variants[v]; return [v, m.files, m.sloc, m.tokens, m.functions, m.decisions, m.functions + m.decisions, m.usedOnly.sloc, m.usedOnly.tokens]; }))}

## SLOC by area

${table(['Variant', ...AREAS], VARIANTS.map((v) => [v, ...AREAS.map((a) => variants[v].areas[a]?.sloc ?? 0)]))}

## Locators

${table(['Variant', 'Locators in code', ...KINDS, 'Calls to label helpers', 'Locators, used code only'],
    VARIANTS.map((v) => [v, variants[v].locators, ...KINDS.map((k) => variants[v].kinds[k] ?? 0), variants[v].labelCalls, variants[v].usedOnly.locators]))}

## Cost and gain of each step

${table(['Step', 'Files changed', 'Lines added', 'Lines removed', 'Net SLOC', 'Net tokens', 'Net cyclomatic', 'Net locators', 'Median time saved (s)'],
    steps.map((s) => [`${s.from} → ${s.to}`, s.files, s.added, s.removed, signed(s.sloc), signed(s.tokens), signed(s.complexity), signed(s.locators), s.savedSeconds.toFixed(1)]))}
`;

fs.writeFileSync(path.join(OUT, 'code-metrics.json'), JSON.stringify({ variants, steps }, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, 'code-metrics.md'), markdown);
console.log(markdown);
