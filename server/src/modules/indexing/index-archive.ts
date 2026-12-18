import { createHash } from 'node:crypto';
import { posix as path } from 'node:path';
import { MAX_DIAGNOSTICS } from '../../lib/persistence-validation.js';
import { MAX_EDGE_REFERENCES, MAX_SYMBOLS } from './evidence.schema.js';
import {
  analyzeSources,
  sourceExtension,
  type Reference,
} from './static-analysis.js';

type Evidence = Omit<Reference, 'specifier'> & { specifier: string };
type ReferenceDiagnostic = Omit<Reference, 'specifier'> & {
  specifier?: string;
  status:
    | 'computed'
    | 'unresolved'
    | 'external'
    | 'external-or-unresolved'
    | 'unsupported';
};
type Diagnostic = {
  code: string;
  message: string;
  path?: string;
  line?: number;
  column?: number;
};
type Edge = {
  target: string;
  references: Evidence[];
  omittedReferences: number;
};

function language(file: string) {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (/^(?:[cm]?ts|tsx)$/.test(extension)) return 'typescript';
  if (/^(?:[cm]?js|jsx)$/.test(extension)) return 'javascript';
  return (
    ({ md: 'markdown', yml: 'yaml', txt: 'text' } as Record<string, string>)[
      extension
    ] ??
    (extension || 'text')
  );
}

export function* indexArchive(files: ReadonlyMap<string, string>) {
  const analyses = analyzeSources(files);
  for (const [file, content] of files) {
    const structural = sourceExtension.test(file);
    const analysis = structural ? analyses.next().value : undefined;
    const edges = new Map<string, Edge>();
    const referenceDiagnostics: ReferenceDiagnostic[] = [];
    const diagnostics: Diagnostic[] = [];
    const counts = {
      unresolvedReferences: 0,
      externalReferences: 0,
      unsupportedReferences: 0,
      syntaxErrors: 0,
      configWarnings: 0,
    };
    let omittedReferenceDiagnostics = 0;
    for (const reference of analysis?.references ?? []) {
      const { target, status, specifier, ...location } = reference;
      if (target && specifier) {
        const targetPath = target.slice('/repo/'.length);
        let edge = edges.get(targetPath);
        if (!edge) {
          edge = { target: targetPath, references: [], omittedReferences: 0 };
          edges.set(targetPath, edge);
        }
        if (edge.references.length < MAX_EDGE_REFERENCES)
          edge.references.push({
            ...location,
            specifier: specifier.slice(0, 1024),
          });
        else edge.omittedReferences++;
        continue;
      }
      const state =
        status === 'internal' || specifier === '' ? 'unsupported' : status;
      if (state === 'unresolved') counts.unresolvedReferences++;
      else if (state === 'external') counts.externalReferences++;
      else if (state === 'external-or-unresolved')
        counts.unresolvedReferences++;
      else counts.unsupportedReferences++;
      if (referenceDiagnostics.length < MAX_DIAGNOSTICS) {
        referenceDiagnostics.push({
          ...location,
          status: state,
          ...(specifier ? { specifier: specifier.slice(0, 1024) } : {}),
        });
      } else omittedReferenceDiagnostics++;
    }
    if (analysis?.warning) {
      counts.configWarnings++;
      diagnostics.push({
        code: analysis.warning,
        path: file,
        message: 'Resolution used default options for this file.',
      });
    }
    counts.syntaxErrors = analysis?.syntax.length ?? 0;
    for (const { code, line, column } of (analysis?.syntax ?? []).slice(
      0,
      MAX_DIAGNOSTICS,
    )) {
      diagnostics.push({
        code: `TS${code}`,
        path: file,
        line,
        column,
        message: 'TypeScript reported a syntax diagnostic.',
      });
    }
    const allSymbols = analysis?.symbols ?? [];
    const symbols = allSymbols
      .filter(({ name }) => name.length > 0 && name.length <= 256)
      .slice(0, MAX_SYMBOLS);
    yield {
      file: {
        path: file,
        language: language(file),
        content,
        analysisKind: structural ? ('structural' as const) : ('text' as const),
        byteSize: Buffer.byteLength(content, 'utf8'),
        lineCount: content.split(/\r\n|[\r\n\u2028\u2029]/u).length,
        contentHash: createHash('sha256').update(content).digest('hex'),
        symbols,
        omittedSymbols: allSymbols.length - symbols.length,
        referenceDiagnostics,
        omittedReferenceDiagnostics,
      },
      counts,
      diagnostics,
      edges: [...edges.values()],
    };
  }
}

export type IndexedFile =
  ReturnType<typeof indexArchive> extends Generator<infer Row> ? Row : never;
