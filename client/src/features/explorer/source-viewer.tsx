import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/languages/definitions/javascript/register';
import 'monaco-editor/languages/definitions/typescript/register';
import 'monaco-editor/languages/definitions/css/register';
import 'monaco-editor/languages/definitions/markdown/register';
import 'monaco-editor/languages/definitions/html/register';
import 'monaco-editor/languages/definitions/yaml/register';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';

globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };
const supportedModes = new Set([
  'javascript',
  'typescript',
  'css',
  'markdown',
  'html',
  'yaml',
]);

export function SourceViewer({
  identity,
  content,
  language,
  line,
}: {
  identity: string;
  content: string;
  language: string;
  line?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const model = monaco.editor.createModel(
      content,
      supportedModes.has(language) ? language : 'plaintext',
      monaco.Uri.from({ scheme: 'atlas', path: '/' + identity }),
    );
    const editor = monaco.editor.create(host.current, {
      model,
      theme: 'vs',
      readOnly: true,
      domReadOnly: true,
      ariaLabel: 'Read-only repository source',
      automaticLayout: true,
      minimap: { enabled: false },
      links: false,
      contextmenu: false,
      stickyScroll: { enabled: false },
      renderValidationDecorations: 'off',
      renderLineHighlight: 'none',
      fontFamily: 'Geist Mono Variable, monospace',
      fontSize: 13,
      lineHeight: 21,
      padding: { top: 12, bottom: 12 },
      scrollBeyondLastLine: false,
      lineNumbers: 'on',
      wordWrap: 'off',
      glyphMargin: false,
      folding: false,
      quickSuggestions: false,
      codeLens: false,
    });
    instance.current = editor;
    return () => {
      instance.current = null;
      editor.dispose();
      model.dispose();
    };
  }, [identity, content, language]);

  useEffect(() => {
    const editor = instance.current;
    if (!editor || !line) return;
    const target = Math.max(
      1,
      Math.min(editor.getModel()?.getLineCount() ?? 1, line),
    );
    const marker = editor.createDecorationsCollection([
      {
        range: new monaco.Range(target, 1, target, 1),
        options: {
          isWholeLine: true,
          className: 'atlas-evidence-line',
          linesDecorationsClassName: 'atlas-evidence-gutter',
        },
      },
    ]);
    editor.setPosition({ lineNumber: target, column: 1 });
    editor.revealLineInCenter(target);
    return () => marker.clear();
  }, [identity, content, language, line]);
  return <div className="source-viewer" ref={host} />;
}
