import { Schema } from 'mongoose';
import {
  boundedArray,
  boundedInteger,
  MAX_DIAGNOSTICS,
  SHA256,
} from '../../lib/persistence-validation.js';
import {
  MAX_FILE_BYTES,
  MAX_SYMBOLS,
  referenceDiagnosticSchema,
  symbolSchema,
} from './evidence.schema.js';

export function isRepositoryPath(value: string) {
  return (
    !/[\\:]/u.test(value) &&
    ![...value].some(
      (character) => character.charCodeAt(0) < 32 || character === '\u007f',
    ) &&
    value
      .split('/')
      .every((part) => part !== '' && part !== '.' && part !== '..')
  );
}

export const fileSchema = new Schema(
  {
    repositoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      immutable: true,
    },
    path: {
      type: String,
      required: true,
      maxlength: 1_024,
      validate: isRepositoryPath,
      immutable: true,
    },
    language: { type: String, required: true, maxlength: 48 },
    analysisKind: {
      type: String,
      enum: ['structural', 'text'],
      required: true,
    },
    content: {
      type: String,
      required(this: { content?: string }) {
        return this.content !== '';
      },
      select: false,
      validate: {
        validator: (value: string) =>
          Buffer.byteLength(value, 'utf8') <= MAX_FILE_BYTES,
        message: 'Source exceeds the UTF-8 byte limit',
      },
    },
    byteSize: boundedInteger(0, MAX_FILE_BYTES),
    lineCount: boundedInteger(1, MAX_FILE_BYTES + 1),
    contentHash: { type: String, required: true, match: SHA256 },
    symbols: { type: [symbolSchema], validate: boundedArray(MAX_SYMBOLS) },
    referenceDiagnostics: {
      type: [referenceDiagnosticSchema],
      validate: boundedArray(MAX_DIAGNOSTICS),
    },
    omittedSymbols: { ...boundedInteger(0), default: 0 },
    omittedReferenceDiagnostics: { ...boundedInteger(0), default: 0 },
  },
  { collection: 'files', collation: { locale: 'simple' }, strict: 'throw' },
);

fileSchema.pre('validate', function () {
  if (
    typeof this.content === 'string' &&
    Buffer.byteLength(this.content, 'utf8') !== this.byteSize
  ) {
    this.invalidate('byteSize', 'Byte size does not match the UTF-8 content');
  }
});

fileSchema.index(
  { repositoryId: 1, path: 1 },
  { unique: true, name: 'unique_repository_path' },
);
