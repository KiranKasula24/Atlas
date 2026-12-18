import { Schema } from 'mongoose';
import { boundedInteger } from '../../lib/persistence-validation.js';

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_SYMBOLS = 2_048;
export const MAX_EDGE_REFERENCES = 2_048;

const embedded = { _id: false, strict: 'throw' } as const;
const sourceLocation = { line: boundedInteger(1), column: boundedInteger(1) };
const referenceFields = {
  kind: {
    type: String,
    required: true,
    enum: ['import', 're-export', 'dynamic', 'require'],
  },
  ...sourceLocation,
  typeOnly: { type: Boolean, required: true },
};

export const symbolSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 256 },
    kind: { type: String, required: true, maxlength: 64 },
    ...sourceLocation,
  },
  embedded,
);

export const referenceSchema = new Schema(
  {
    ...referenceFields,
    specifier: { type: String, required: true, maxlength: 1_024 },
  },
  embedded,
);

export const referenceDiagnosticSchema = new Schema(
  {
    ...referenceFields,
    specifier: { type: String, maxlength: 1_024 },
    status: {
      type: String,
      required: true,
      enum: [
        'unresolved',
        'external',
        'external-or-unresolved',
        'unsupported',
        'computed',
      ],
    },
  },
  embedded,
);
