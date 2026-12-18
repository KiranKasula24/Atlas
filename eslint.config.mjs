import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(globalIgnores(['**/dist/**', '**/coverage/**']), {
  files: ['server/**/*.ts'],
  extends: [tseslint.configs.recommended],
  rules: { 'no-debugger': 'error' },
});
