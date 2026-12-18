import { Schema } from 'mongoose';
import {
  boundedArray,
  boundedInteger,
  MAX_DIAGNOSTICS,
  SHA256,
} from '../../lib/persistence-validation.js';

const embedded = { _id: false, strict: 'throw' } as const;
const statusValues = [
  'queued',
  'indexing',
  'ready',
  'failed',
  'deleting',
] as const;

function isGitHubSource(this: { kind?: string }) {
  return this.kind === 'github';
}

const sourceSchema = new Schema(
  {
    kind: { type: String, required: true, enum: ['zip', 'github'] },
    owner: {
      type: String,
      required: isGitHubSource,
      maxlength: 39,
      match: /^[a-z\d]+(?:-[a-z\d]+)*$/i,
    },
    repo: {
      type: String,
      required: isGitHubSource,
      maxlength: 100,
      match: /^(?!\.{1,2}$)[\w.-]+$/,
    },
    commitSha: { type: String, match: /^[a-f0-9]{40}$/ },
  },
  embedded,
);

const countersSchema = new Schema(
  {
    filesDiscovered: { ...boundedInteger(0, 10_000), default: 0 },
    filesIndexed: { ...boundedInteger(0, 1_500), default: 0 },
    bytesIndexed: { ...boundedInteger(0, 10 * 1024 * 1024), default: 0 },
  },
  embedded,
);

const diagnosticSummarySchema = new Schema(
  {
    unresolvedReferences: { ...boundedInteger(0), default: 0 },
    externalReferences: { ...boundedInteger(0), default: 0 },
    unsupportedReferences: { ...boundedInteger(0), default: 0 },
    skippedFiles: { ...boundedInteger(0), default: 0 },
    syntaxErrors: { ...boundedInteger(0), default: 0 },
    configWarnings: { ...boundedInteger(0), default: 0 },
  },
  embedded,
);

const diagnosticSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      maxlength: 64,
      match: /^[a-z0-9_-]+$/i,
    },
    message: { type: String, required: true, maxlength: 256 },
    path: { type: String, maxlength: 1_024 },
    line: { ...boundedInteger(1), required: false },
    column: { ...boundedInteger(1), required: false },
  },
  embedded,
);

const statsSchema = new Schema(
  {
    fileCount: boundedInteger(0, 1_500),
    lineCount: boundedInteger(0),
    symbolCount: boundedInteger(0),
    edgeCount: boundedInteger(0),
  },
  embedded,
);

const errorSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      maxlength: 64,
      match: /^[A-Z][A-Z0-9_]*$/,
    },
    message: { type: String, required: true, maxlength: 256 },
  },
  embedded,
);

export const repositorySchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    source: { type: sourceSchema, required: true },
    archiveHash: { type: String, match: SHA256 },
    status: {
      type: String,
      required: true,
      enum: statusValues,
      default: 'queued',
    },
    stage: { type: String, required: true, maxlength: 64, default: 'queued' },
    counters: { type: countersSchema, default: () => ({}) },
    diagnosticSummary: { type: diagnosticSummarySchema, default: () => ({}) },
    diagnostics: {
      type: [diagnosticSchema],
      validate: boundedArray(MAX_DIAGNOSTICS),
    },
    stats: { type: statsSchema },
    error: { type: errorSchema },
    duplicateOf: { type: Schema.Types.ObjectId, ref: 'Repository' },
  },
  { collection: 'repositories', timestamps: true, strict: 'throw' },
);

repositorySchema.pre('validate', function () {
  const { source, stats, status } = this;
  if (
    source?.kind === 'zip' &&
    (source.owner != null || source.repo != null || source.commitSha != null)
  ) {
    this.invalidate('source', 'ZIP imports cannot include GitHub coordinates');
  }
  if (source?.kind === 'github' && status === 'ready' && !source.commitSha) {
    this.invalidate(
      'source.commitSha',
      'Ready GitHub repositories require a resolved commit',
    );
  }
  if (stats && status !== 'ready') {
    this.invalidate(
      'stats',
      'Statistics are only stored for ready repositories',
    );
  }
});

repositorySchema.index(
  { ownerId: 1, createdAt: -1 },
  { name: 'owner_recent_repositories' },
);
repositorySchema.index(
  { ownerId: 1, status: 1 },
  { name: 'owner_repository_status' },
);
repositorySchema.index(
  { ownerId: 1, archiveHash: 1 },
  {
    unique: true,
    name: 'unique_ready_owner_archive',
    partialFilterExpression: {
      status: 'ready',
      archiveHash: { $type: 'string' },
    },
  },
);
