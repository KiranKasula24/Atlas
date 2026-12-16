import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { analyzeFixture } from './analyze.ts';
import { fixtures } from './fixtures.ts';

// An actual disk file is absent from the map. Probe via an absolute import as well.
const diskFile = fileURLToPath(new URL('./analyze.ts', import.meta.url)).replaceAll('\\', '/');
assert.ok(existsSync(diskFile));
assert.ok(existsSync(new URL('../../package.json', import.meta.url)));
const input = new Map(fixtures).set('disk.ts', `import ${JSON.stringify(diskFile)};`);

const systemReads = {
  readFile: ts.sys.readFile,
  fileExists: ts.sys.fileExists,
  directoryExists: ts.sys.directoryExists,
  readDirectory: ts.sys.readDirectory,
  getDirectories: ts.sys.getDirectories,
  realpath: ts.sys.realpath,
  getCurrentDirectory: ts.sys.getCurrentDirectory,
};
function rejectSystemAccess(): never {
  throw new Error('Compiler attempted to use the host filesystem or working directory');
}
for (const key of Object.keys(systemReads)) {
  Object.assign(ts.sys, { [key]: rejectSystemAccess });
}
let results: ReturnType<typeof analyzeFixture>;
let unconfigured: ReturnType<typeof analyzeFixture>;
try {
  results = analyzeFixture(input);
  unconfigured = analyzeFixture(new Map([
    ['main.ts', "import './target';\nimport 'target';"],
    ['target.ts', 'export const value = 1;'],
  ]));
} finally {
  Object.assign(ts.sys, systemReads);
}
assert.deepEqual(unconfigured[0].config, null);
assert.deepEqual(unconfigured[0].warning, null);
assert.deepEqual(unconfigured[0].references.map(({ status, target }) => [status, target]), [
  ['internal', '/repo/target.ts'],
  ['external-or-unresolved', null],
]);

function file(relativePath: string) {
  const result = results.find(({ file }) => file === `/repo/${relativePath}`);
  assert.ok(result, relativePath);
  return result;
}

const main = file('app/main.ts');
const referenceRows = main.references.map(({ kind, specifier, typeOnly, line, column, target, status }) =>
  [kind, specifier, typeOnly, line, column, target, status]);
assert.deepEqual(referenceRows, [
  ['import', './helpers', false, 1, 24, '/repo/app/helpers/index.ts', 'internal'],
  ['import', '@lib/value', false, 2, 23, '/repo/app/local/value.ts', 'internal'],
  ['import', './types.js', true, 3, 28, '/repo/app/types.ts', 'internal'],
  ['re-export', './types', true, 4, 43, '/repo/app/types.ts', 'internal'],
  ['import', './theme.css', false, 5, 8, '/repo/app/theme.css', 'internal'],
  ['import', './data.json', false, 6, 8, '/repo/app/data.json', 'internal'],
  ['dynamic', './view.jsx', false, 7, 27, '/repo/app/view.jsx', 'internal'],
  ['dynamic', null, false, 8, 31, null, 'computed'],
  ['import', './missing', false, 9, 8, null, 'unresolved'],
  ['import', '@lib/missing', false, 10, 8, null, 'unresolved'],
  ['import', 'react', false, 11, 8, null, 'external-or-unresolved'],
  ['import', './Theme.css', false, 12, 8, null, 'unresolved'],
  ['import', '../../package.json', false, 13, 8, null, 'unresolved'],
]);

function symbolRows(result: typeof main) {
  return result.symbols.map(({ name, kind, line, column }) => [name, kind, line, column]);
}
assert.deepEqual(symbolRows(main), [
  ['PublicShape', 'NamedExport', 4, 24],
  ['load', 'VariableDeclaration', 7, 7],
  ['computed', 'VariableDeclaration', 8, 7],
  ['Model', 'ClassDeclaration', 14, 14],
  ['export', 'ExportModifier', 14, 1],
  ['State', 'InterfaceDeclaration', 15, 11],
  ['Id', 'TypeAliasDeclaration', 16, 6],
  ['Mode', 'EnumDeclaration', 17, 6],
]);
assert.deepEqual(symbolRows(file('app/view.jsx')), [
  ['View', 'FunctionDeclaration', 2, 25],
  ['export', 'ExportModifier', 2, 1],
  ['default', 'DefaultExport', 2, 8],
]);
assert.deepEqual(symbolRows(file('app/legacy.js')), [
  ['dep', 'VariableDeclaration', 1, 7],
  ['exports', 'CommonJSExport', 2, 8],
  ['helper', 'CommonJSExport', 3, 9],
]);
assert.deepEqual(file('app/legacy.js').references, [{
  kind: 'require', specifier: './helpers', typeOnly: false, line: 1, column: 21,
  target: '/repo/app/helpers/index.ts', status: 'internal',
}]);

assert.equal(main.config, '/repo/app/jsconfig.json');
assert.equal(file('root.ts').config, '/repo/tsconfig.json');
assert.equal(file('root.ts').references[1].typeOnly, true);
assert.equal(file('root.ts').references[2].status, 'unresolved');
assert.equal(file('disk.ts').references[0].status, 'unresolved');
assert.equal(file('broken/main.ts').warning, 'invalid-config');
assert.equal(file('extended/main.ts').warning, 'unsupported-extends');
assert.equal(file('extended/main.ts').references[1].status, 'external-or-unresolved');
assert.deepEqual(file('broken/main.ts').syntax, [{ code: 1109, line: 2, column: 23 }]);
assert.ok(results.filter(({ file }) => file !== '/repo/broken/main.ts').every(({ syntax }) => !syntax.length));

const edges = results.flatMap(({ file, references }) =>
  [...new Set(references.flatMap(({ target }) => target ? [target] : []))]
    .map((target) => [file, target]));
assert.deepEqual(edges, [
  ['/repo/app/legacy.js', '/repo/app/helpers/index.ts'],
  ['/repo/app/view.jsx', '/repo/app/legacy.js'],
  ['/repo/app/main.ts', '/repo/app/helpers/index.ts'],
  ['/repo/app/main.ts', '/repo/app/local/value.ts'],
  ['/repo/app/main.ts', '/repo/app/types.ts'],
  ['/repo/app/main.ts', '/repo/app/theme.css'],
  ['/repo/app/main.ts', '/repo/app/data.json'],
  ['/repo/app/main.ts', '/repo/app/view.jsx'],
  ['/repo/root.ts', '/repo/shared/value.ts'],
  ['/repo/root.ts', '/repo/app/types.ts'],
  ['/repo/broken/main.ts', '/repo/shared/value.ts'],
  ['/repo/extended/main.ts', '/repo/shared/value.ts'],
]);

console.log(`Node ${process.version}, TypeScript ${ts.version}`);
for (const [heading, rows] of [
  ['Main symbols [name, kind, line, column]', symbolRows(main)],
  ['Main references [kind, specifier, typeOnly, line, column, target, status]', referenceRows],
  ['Main fixture edges [importer, target]', edges],
] as const) {
  console.log(heading);
  for (const row of rows) console.log(JSON.stringify(row));
}
console.log('Config warnings [file, warning]');
for (const { file, warning } of results.filter(({ warning }) => warning)) {
  console.log(JSON.stringify([file, warning]));
}
console.log('Syntax diagnostic', JSON.stringify(file('broken/main.ts').syntax[0]));
console.log(`M0 PASS: ${results.length} source files, ${edges.length} edges, no host filesystem fallback`);
console.log(`No-config fixture PASS: ${unconfigured.length} source files, 1 edge`);
