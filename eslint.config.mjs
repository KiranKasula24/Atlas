import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(globalIgnores(['**/dist/**', '**/coverage/**']), {
  files: ['server/**/*.ts', 'client/**/*.ts', 'client/**/*.tsx'],
  extends: [tseslint.configs.recommended],
  rules: { 'no-debugger': 'error' },
});
