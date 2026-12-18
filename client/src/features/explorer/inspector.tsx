import { ArrowDownLeft, ArrowUpRight, Braces, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorPanel, LoadingState } from '@/components/shared/states';
import type { Source } from '@/lib/api';
import { humanize } from '@/lib/format';

function Edges({
  title,
  page,
  select,
  current,
  inbound,
}: {
  title: string;
  page: Source['incoming'];
  select: (id: string, line?: number) => void;
  current: string;
  inbound?: boolean;
}) {
  const Icon = inbound ? ArrowDownLeft : ArrowUpRight;
  return (
    <section className="edge-section">
      <h3>
        <Icon /> {title} <span>{page.total}</span>
      </h3>
      {!page.items.length && (
        <p className="muted-empty">None in this snapshot.</p>
      )}
      {page.items.map((edge) => (
        <Collapsible key={edge.fileId} className="edge-item">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="edge-trigger" title={edge.path}>
              <code>{edge.path}</code>
              <span>{edge.referenceCount}</span>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="edge-evidence">
            <p>Evidence in {inbound ? 'dependent file' : 'current file'}</p>
            {edge.references.map((reference, index) => (
              <Button
                key={index}
                variant="ghost"
                className="evidence-row"
                onClick={() =>
                  select(inbound ? edge.fileId : current, reference.line)
                }
                title={reference.specifier}
              >
                <code>{reference.specifier}</code>
                <small>
                  {humanize(reference.kind)}
                  {reference.typeOnly ? ' · Type-only' : ''} · {reference.line}:
                  {reference.column}
                </small>
              </Button>
            ))}
            {edge.referencesTruncated && (
              <p>
                {edge.referenceCount - edge.references.length} more references.
              </p>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => select(edge.fileId)}
            >
              Open file
            </Button>
          </CollapsibleContent>
        </Collapsible>
      ))}
      {page.truncated && (
        <p className="muted-empty">
          Showing {page.items.length} of {page.total} files.
        </p>
      )}
    </section>
  );
}

export function Inspector({
  source,
  loading,
  error,
  retry,
  choose,
}: {
  source?: Source;
  loading: boolean;
  error: unknown;
  retry: () => void;
  choose: (id: string, line?: number) => void;
}) {
  return (
    <section className="inspector" aria-label="File details">
      <div className="panel-head">
        <h2>Details</h2>
        <Info size={15} />
      </div>
      {loading ? (
        <div className="p-4">
          <LoadingState label="Loading file details" />
        </div>
      ) : !source ? (
        <div className="p-4">
          {error ? (
            <ErrorPanel error={error} retry={retry} />
          ) : (
            <p className="muted-empty">
              Select a file to inspect its evidence.
            </p>
          )}
        </div>
      ) : (
        <Tabs defaultValue="symbols" className="inspector-tabs">
          <TabsList aria-label="File evidence" className="inspector-tabs-list">
            <TabsTrigger value="symbols">Symbols</TabsTrigger>
            <TabsTrigger value="edges">Dependencies</TabsTrigger>
            <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
          </TabsList>
          <TabsContent value="symbols" className="inspector-body">
            {!source.symbols.length && (
              <p className="muted-empty">No symbols in this file.</p>
            )}
            <ul className="divide-y">
              {source.symbols.map(({ name, kind, line, column }, index) => (
                <li key={index}>
                  <Button
                    variant="ghost"
                    className="evidence-row"
                    onClick={() => choose(source.id, line)}
                    title={name}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <Braces size={14} className="shrink-0" />
                      <code>{name}</code>
                    </span>
                    <small>
                      {humanize(kind)} · {line}:{column}
                    </small>
                  </Button>
                </li>
              ))}
            </ul>
            {source.omittedSymbols > 0 && (
              <p className="muted-empty">
                {source.omittedSymbols} omitted symbols.
              </p>
            )}
          </TabsContent>
          <TabsContent value="edges" className="inspector-body">
            <Edges
              title="Incoming dependents"
              page={source.incoming}
              current={source.id}
              select={choose}
              inbound
            />
            <Edges
              title="Outgoing imports"
              page={source.outgoing}
              current={source.id}
              select={choose}
            />
          </TabsContent>
          <TabsContent value="diagnostics" className="inspector-body">
            {!source.referenceDiagnostics.length && (
              <p className="muted-empty">
                No reference diagnostics in this file.
              </p>
            )}
            {source.referenceDiagnostics.map((item, index) => (
              <Button
                key={index}
                variant="ghost"
                className="evidence-row"
                onClick={() => choose(source.id, item.line)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Badge
                    variant="secondary"
                    className={
                      item.status.startsWith('external') ? '' : 'warning-badge'
                    }
                  >
                    {humanize(item.status)}
                  </Badge>
                  <code>{item.specifier || 'Expression'}</code>
                </span>
                <small>
                  {humanize(item.kind)}
                  {item.typeOnly ? ' · Type-only' : ''} · {item.line}:
                  {item.column}
                </small>
              </Button>
            ))}
            {source.omittedReferenceDiagnostics > 0 && (
              <p className="muted-empty">
                {source.omittedReferenceDiagnostics} omitted diagnostics.
              </p>
            )}
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
