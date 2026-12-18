import { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;
type FileMetadata = {
  _id: Types.ObjectId;
  path: string;
  language: string;
  analysisKind: string;
  lineCount: number;
};
const EDGE_LIMIT = 100;
const EVIDENCE_LIMIT = 32;
type EdgeReference = {
  specifier: string;
  kind: string;
  line: number;
  column: number;
  typeOnly: boolean;
};
type DisplayEdge = {
  fileId: Types.ObjectId;
  references: EdgeReference[];
  referenceCount: number;
};

export const fileMissing = () =>
  new AppError(404, 'NOT_FOUND', 'File not found.');

export function fileMetadata(row: FileMetadata) {
  return {
    id: row._id.toString(),
    path: row.path,
    language: row.language,
    analysisKind: row.analysisKind,
    lineCount: row.lineCount,
  };
}

async function fileEdges(
  models: Models,
  repositoryId: Types.ObjectId,
  fileId: Types.ObjectId,
  direction: 'incoming' | 'outgoing',
) {
  const [end, other] =
    direction === 'incoming'
      ? ['toFileId', 'fromFileId']
      : ['fromFileId', 'toFileId'];
  const filter = { repositoryId, [end]: fileId };
  const [edges, total] = await Promise.all([
    models.Dependency.aggregate<DisplayEdge>([
      { $match: filter },
      { $sort: { [other]: 1 } },
      { $limit: EDGE_LIMIT },
      {
        $project: {
          _id: 0,
          fileId: `$${other}`,
          references: { $slice: ['$references', EVIDENCE_LIMIT] },
          referenceCount: {
            $add: [
              { $size: '$references' },
              { $ifNull: ['$omittedReferences', 0] },
            ],
          },
        },
      },
    ]),
    models.Dependency.countDocuments(filter),
  ]);
  const files = await models.File.find({
    repositoryId,
    _id: { $in: edges.map((edge) => edge.fileId) },
  })
    .select('path')
    .lean();
  const paths = new Map(files.map((file) => [file._id.toString(), file.path]));
  const items = edges.flatMap((edge) => {
    const id = edge.fileId.toString();
    const path = paths.get(id);
    if (path === undefined) return [];
    return [
      {
        fileId: id,
        path,
        references: edge.references.map(
          ({ specifier, kind, line, column, typeOnly }) => ({
            specifier,
            kind,
            line,
            column,
            typeOnly,
          }),
        ),
        referenceCount: edge.referenceCount,
        referencesTruncated: edge.referenceCount > edge.references.length,
      },
    ];
  });
  return { items, total, truncated: total > items.length };
}

export async function readSource(
  models: Models,
  repositoryId: Types.ObjectId,
  fileId: string,
) {
  const file = await models.File.findOne({ repositoryId, _id: fileId })
    .select('+content')
    .lean();
  if (!file) throw fileMissing();
  if (typeof file.content !== 'string')
    throw new Error('Indexed source is missing');
  const [incoming, outgoing] = await Promise.all([
    fileEdges(models, repositoryId, file._id, 'incoming'),
    fileEdges(models, repositoryId, file._id, 'outgoing'),
  ]);
  return {
    ...fileMetadata(file),
    content: file.content,
    byteSize: file.byteSize,
    symbols: file.symbols.map(({ name, kind, line, column }) => ({
      name,
      kind,
      line,
      column,
    })),
    referenceDiagnostics: file.referenceDiagnostics.map(
      ({ specifier, kind, line, column, typeOnly, status }) => ({
        specifier,
        kind,
        line,
        column,
        typeOnly,
        status,
      }),
    ),
    omittedSymbols: file.omittedSymbols,
    omittedReferenceDiagnostics: file.omittedReferenceDiagnostics,
    incoming,
    outgoing,
  };
}
