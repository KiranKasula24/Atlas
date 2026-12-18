import { describe, expect, it } from 'vitest';
import {
  circularGroups,
  createGraph,
  impact,
  neighborhood,
  type DependencyGraph,
} from '../../src/modules/analysis/graph.js';
import { indexArchive } from '../../src/modules/indexing/index-archive.js';

function connect(graph: DependencyGraph, from: number, to: number) {
  graph.outgoing[from]?.push(to);
  graph.incoming[to]?.push(from);
}

describe('production indexing and graph analysis', () => {
  it('indexes all JS/TS extensions and resolves known aliases, supporting text and diagnostics', () => {
    const files = new Map([
      [
        'tsconfig.json',
        '{ // JSONC\n "compilerOptions":{"paths":{"@src/*":["./src/*"]}} }',
      ],
      ['package.json', '{"dependencies":{"example-module":"1.0.0"}}'],
      [
        'src/app.ts',
        [
          "import type { Model } from '@src/model.js';",
          "import './style.css';",
          "import 'example-module/path';",
          "import '@src/missing';",
          'void import(name);',
          'const Broken = ;',
        ].join('\n'),
      ],
      ['src/model.ts', 'export interface Model {}'],
      ['src/style.css', 'body {}'],
      ...['js', 'jsx', 'mjs', 'cjs', 'tsx', 'mts', 'cts'].map(
        (ext): [string, string] => [
          `src/format.${ext}`,
          ext.endsWith('sx')
            ? 'export const Component = () => <div />;'
            : 'export const Marker = 1;',
        ],
      ),
    ]);
    const rows = [...indexArchive(files)];
    expect(
      rows.filter(({ file }) => file.analysisKind === 'structural'),
    ).toHaveLength(9);
    expect(
      rows
        .filter(({ file }) => file.analysisKind === 'structural')
        .every(({ file }) => file.symbols.length > 0),
    ).toBe(true);
    const app = rows.find(({ file }) => file.path === 'src/app.ts');
    expect(app?.edges.map(({ target }) => target)).toEqual([
      'src/model.ts',
      'src/style.css',
    ]);
    expect(app?.edges[0]?.references[0]).toMatchObject({
      line: 1,
      typeOnly: true,
      specifier: '@src/model.js',
    });
    expect(app?.file.referenceDiagnostics.map(({ status }) => status)).toEqual([
      'external',
      'unresolved',
      'computed',
    ]);
    expect(app?.diagnostics).toEqual([
      {
        code: 'TS1109',
        path: 'src/app.ts',
        line: 6,
        column: 16,
        message: 'TypeScript reported a syntax diagnostic.',
      },
    ]);
  });

  it('handles circular, self-referencing and disconnected components with stable shortest paths', () => {
    const graph = createGraph(
      ['a', 'b', 'c', 'd.test.ts', 'other'].map((path) => ({ path, id: path })),
    );
    for (const [from, to] of [
      [0, 1],
      [1, 0],
      [2, 0],
      [3, 1],
      [3, 2],
      [4, 4],
    ] as const)
      connect(graph, from, to);
    expect(circularGroups(graph)).toEqual([[0, 1], [4]]);
    const result = impact(graph, 0, 1, 5);
    expect(result).toMatchObject({
      total: 3,
      direct: 2,
      transitive: 1,
      tests: 1,
    });
    expect(result.items.map(({ fileId }) => fileId)).toEqual([
      'b',
      'c',
      'd.test.ts',
    ]);
    expect(result.items[2]?.pathToTarget.map(({ path }) => path)).toEqual([
      'd.test.ts',
      'b',
      'a',
    ]);
    expect(impact(graph, 4, 1, 5).items).toEqual([]);
  });

  it('keeps node and edge responses bounded and visits the maximum-length dependency chain', () => {
    const graph = createGraph(
      Array.from({ length: 1500 }, (_, index) => ({
        id: String(index),
        path: `${index}.ts`,
      })),
    );
    for (let vertex = 0; vertex < 1499; vertex++)
      connect(graph, vertex, vertex + 1);
    expect(circularGroups(graph)).toEqual([]);
    expect(impact(graph, 1499, 1, 1)).toMatchObject({
      total: 1499,
      direct: 1,
      transitive: 1498,
    });
    for (let vertex = 2; vertex < 110; vertex++) connect(graph, 0, vertex);
    for (let from = 1; from < 95; from++) {
      for (let to = 1; to < 95; to++)
        if (from !== to && to !== from + 1) connect(graph, from, to);
    }
    const result = neighborhood(graph, 0, 1, 'outgoing');
    expect(result).toMatchObject({ totalNodes: 110, truncated: true });
    expect(result.nodes).toHaveLength(100);
    expect(result.edges).toHaveLength(500);
    const ids = new Set(result.nodes.map(({ id }) => id));
    expect(
      result.edges.every(
        ({ fromFileId, toFileId }) => ids.has(fromFileId) && ids.has(toFileId),
      ),
    ).toBe(true);
  });
});
