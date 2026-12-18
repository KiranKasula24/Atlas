import { Schema } from 'mongoose';
import {
  boundedArray,
  boundedInteger,
} from '../../lib/persistence-validation.js';
import { MAX_EDGE_REFERENCES, referenceSchema } from './evidence.schema.js';

export const dependencySchema = new Schema(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      immutable: true,
    },
    fromFileId: {
      type: Schema.Types.ObjectId,
      ref: 'File',
      required: true,
      immutable: true,
    },
    toFileId: {
      type: Schema.Types.ObjectId,
      ref: 'File',
      required: true,
      immutable: true,
    },
    references: {
      type: [referenceSchema],
      required: true,
      validate: boundedArray(MAX_EDGE_REFERENCES, 1),
    },
    omittedReferences: { ...boundedInteger(0), default: 0 },
  },
  { collection: 'dependencies', strict: 'throw' },
);

dependencySchema.index(
  { repositoryId: 1, fromFileId: 1, toFileId: 1 },
  { unique: true, name: 'unique_repository_edge' },
);
dependencySchema.index(
  { repositoryId: 1, toFileId: 1, fromFileId: 1 },
  { name: 'repository_incoming_edges' },
);
