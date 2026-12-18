import type { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
type SearchInput = {
  q: string;
  scope: 'all' | 'path' | 'symbol' | 'content';
  page: number;
  pageSize: number;
};
type Match = {
  fileId: string;
  path: string;
  kind: 'path' | 'symbol' | 'content';
  symbol?: string;
  line?: number;
  snippet?: string;
};

function contentMatch(content: string, query: RegExp) {
  const match = query.exec(content);
  if (!match) return undefined;
  const offset = match.index;
  const precedingLines = content
    .slice(0, offset)
    .split(/\r\n|[\r\n\u2028\u2029]/u);
  const lineStart = offset - (precedingLines.at(-1)?.length ?? 0);
  const start = Math.max(lineStart, offset - 60);
  const snippet =
    content.slice(start, start + 180).split(/[\r\n\u2028\u2029]/u, 1)[0] ?? '';
  return { line: precedingLines.length, snippet };
}

export async function searchFiles(
  models: Models,
  repositoryId: Types.ObjectId,
  input: SearchInput,
) {
  const { scope, page, pageSize } = input;
  const query = new RegExp(
    input.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'iu',
  );
  const find = models.File.find({ repositoryId }).select('path');
  if (scope === 'symbol' || scope === 'all') find.select('symbols');
  if (scope === 'content' || scope === 'all') find.select('content +content');
  const cursor = find.sort({ path: 1 }).lean().cursor({ batchSize: 12 });
  const items: Match[] = [];
  const offset = (page - 1) * pageSize;
  let total = 0;
  const add = (item: Match) => {
    if (total >= offset && items.length < pageSize) items.push(item);
    total++;
  };
  for await (const row of cursor) {
    const file = { fileId: row._id.toString(), path: row.path };
    if ((scope === 'path' || scope === 'all') && query.test(row.path))
      add({ ...file, kind: 'path' });
    if (scope === 'symbol' || scope === 'all') {
      for (const symbol of (row.symbols ?? []).sort(
        (a, b) => a.line - b.line || a.column - b.column,
      )) {
        if (query.test(symbol.name))
          add({
            ...file,
            kind: 'symbol',
            symbol: symbol.name,
            line: symbol.line,
          });
      }
    }
    if (scope === 'content' || scope === 'all') {
      if (typeof row.content !== 'string')
        throw new Error('Indexed source is missing');
      const match = contentMatch(row.content, query);
      if (match) add({ ...file, kind: 'content', ...match });
    }
  }
  return { items, page, pageSize, total };
}
