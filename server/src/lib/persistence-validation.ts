export const MAX_DIAGNOSTICS = 200;
export const SHA256 = /^[0-9a-f]{64}$/;

export function boundedInteger(min: number, max = Number.MAX_SAFE_INTEGER) {
  return {
    type: Number,
    required: true as const,
    min,
    max,
    validate: Number.isSafeInteger,
  };
}

export function boundedArray(max: number, min = 0) {
  return {
    validator: (values: unknown) =>
      Array.isArray(values) &&
      values.length >= min &&
      values.length <= max &&
      values.every((entry) => entry != null),
    message: `Expected ${min} to ${max} entries`,
  };
}
