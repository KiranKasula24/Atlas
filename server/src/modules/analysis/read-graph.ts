import type { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { circularGroups, createGraph, type DependencyGraph } from './graph.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;

export async function readGraph(models: Models, repositoryId: Types.ObjectId) {
  const rows = await models.File.find({ repositoryId })
    .select('path language lineCount')
    .sort({ path: 1 })
    .lean();
  const graph = createGraph(
    rows.map((row) => ({ id: row._id.toString(), path: row.path })),
  );
  const cursor = models.Dependency.find({ repositoryId })
    .select('fromFileId toFileId -_id')
    .lean()
    .cursor({ batchSize: 1024 });
  let edgeCount = 0;
  for await (const edge of cursor) {
    const from = graph.indexes.get(edge.fromFileId.toString());
    const to = graph.indexes.get(edge.toFileId.toString());
    const outgoing = from === undefined ? undefined : graph.outgoing[from];
    const incoming = to === undefined ? undefined : graph.incoming[to];
    if (from === undefined || to === undefined || !incoming || !outgoing)
      continue;
    outgoing.push(to);
    incoming.push(from);
    edgeCount++;
  }
  for (const list of [...graph.incoming, ...graph.outgoing])
    list.sort((a, b) => a - b);
  return { graph, rows, edgeCount };
}

function highestDegree(graph: DependencyGraph, adjacency: number[][]) {
  return graph.files
    .map((file, index) => ({
      fileId: file.id,
      path: file.path,
      degree: adjacency[index]?.length ?? 0,
    }))
    .filter(({ degree }) => degree > 0)
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 10);
}

export async function readArchitecture(
  models: Models,
  repositoryId: Types.ObjectId,
  stats?: { symbolCount: number } | null,
) {
  const { graph, rows, edgeCount } = await readGraph(models, repositoryId);
  const languages = new Map<
    string,
    { language: string; fileCount: number; lineCount: number }
  >();
  let lineCount = 0;
  for (const row of rows) {
    const entry = languages.get(row.language) ?? {
      language: row.language,
      fileCount: 0,
      lineCount: 0,
    };
    entry.fileCount++;
    entry.lineCount += row.lineCount;
    lineCount += row.lineCount;
    languages.set(row.language, entry);
  }
  return {
    counts: {
      fileCount: rows.length,
      edgeCount,
      lineCount,
      symbolCount: stats?.symbolCount ?? 0,
    },
    languageDistribution: [...languages.values()].sort(
      (a, b) => b.fileCount - a.fileCount || (a.language < b.language ? -1 : 1),
    ),
    cycleGroups: circularGroups(graph).map((group) =>
      group.map((vertex) => graph.files[vertex]),
    ),
    topIncoming: highestDegree(graph, graph.incoming),
    topOutgoing: highestDegree(graph, graph.outgoing),
  };
}
