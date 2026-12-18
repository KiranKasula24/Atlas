import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { FileCode2, Info, Route } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  ErrorPanel,
  LoadingState,
  PageHeading,
} from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSnapshot } from '@/features/repositories/repository-layout';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import {
  impactLink,
  objectId,
  repoPath,
  type Direction,
  type FileRow,
  type Source,
} from '@/lib/api';
import { basename, humanize } from '@/lib/format';
import { useData } from '@/lib/queries';
import { FileBrowser } from './file-browser';
import { Inspector } from './inspector';

const Viewer = lazy(() =>
  import('./source-viewer').then(({ SourceViewer }) => ({
    default: SourceViewer,
  })),
);
const Graph = lazy(() =>
  import('@/components/shared/graph-view').then(({ GraphView }) => ({
    default: GraphView,
  })),
);

export function Explorer() {
  const { user, repository } = useSnapshot();
  const id = repository.id;
  const [params, setParams] = useSearchParams();
  const rawFile = params.get('file');
  const desktop = useBreakpoint(1200);
  const tablet = useBreakpoint(768);
  const view = params.get('view') === 'graph' ? 'graph' : 'source';
  const lineText = params.get('line') ?? '';
  const line = /^[1-9]\d{0,5}$/.test(lineText) ? Number(lineText) : undefined;
  const [mobilePane, setMobilePane] = useState<'files' | 'details' | null>(
    rawFile ? null : 'files',
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const files = useData<FileRow[]>(
    user.id,
    ['repo', id, 'files'],
    repoPath(id, '/files'),
  );
  const selected = objectId(rawFile)
    ? files.data?.find((file) => file.id === rawFile?.toLowerCase())
    : undefined;
  const source = useData<Source>(
    user.id,
    ['repo', id, 'source', selected?.id],
    selected ? repoPath(id, `/files/${selected.id}`) : null,
  );
  const [settings, setSettings] = useState<{
    id?: string;
    depth: number;
    direction: Direction;
  }>({ depth: 1, direction: 'both' });
  const depth = settings.id === selected?.id ? settings.depth : 1;
  const direction = settings.id === selected?.id ? settings.direction : 'both';

  useEffect(() => {
    if (rawFile !== null || !files.data?.length) return;
    const first =
      files.data.find((file) => file.analysisKind === 'structural') ??
      files.data[0];
    if (first) setParams({ file: first.id, view }, { replace: true });
  }, [rawFile, files.data, setParams, view]);

  const selectFile = useCallback(
    (
      fileId: string,
      evidenceLine?: number,
      mode: 'source' | 'graph' = 'source',
    ) => {
      const path = new URLSearchParams({ file: fileId, view: mode });
      if (evidenceLine) path.set('line', String(evidenceLine));
      setMobilePane(null);
      setSheetOpen(false);
      setParams(path);
    },
    [setParams],
  );
  const fromGraph = useCallback(
    (fileId: string) => selectFile(fileId, undefined, 'graph'),
    [selectFile],
  );

  function changeView(mode: 'source' | 'graph') {
    if (selected)
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set('view', mode);
        return next;
      });
  }

  const sourcePanel = selected ? (
    <div className="source-frame">
      {source.isPending ? (
        <LoadingState label="Loading source" />
      ) : source.isError ? (
        <ErrorPanel
          error={source.error}
          retry={() => void source.refetch()}
          title="Could not load source"
        />
      ) : (
        source.data && (
          <Suspense
            fallback={<LoadingState label="Opening read-only source" />}
          >
            <Viewer
              key={selected.id}
              identity={`${user.id}/${id}/${selected.id}`}
              content={source.data.content}
              language={source.data.language}
              line={line}
            />
          </Suspense>
        )
      )}
    </div>
  ) : null;
  const graphPanel = selected ? (
    <Suspense fallback={<LoadingState label="Opening graph" />}>
      <Graph
        owner={user.id}
        repoId={id}
        fileId={selected.id}
        depth={depth}
        direction={direction}
        select={fromGraph}
        onDepth={(value) =>
          setSettings({ id: selected.id, depth: value, direction })
        }
        onDirection={(value) =>
          setSettings({ id: selected.id, depth, direction: value })
        }
      />
    </Suspense>
  ) : null;

  const browser = files.isPending ? (
    <div className="p-4">
      <LoadingState label="Loading files" />
    </div>
  ) : files.isError ? (
    <div className="p-4">
      <ErrorPanel
        error={files.error}
        retry={() => void files.refetch()}
        title="Could not load files"
      />
    </div>
  ) : (
    <FileBrowser
      owner={user.id}
      repoId={id}
      files={files.data ?? []}
      selected={selected}
      choose={selectFile}
    />
  );
  const inspector = (
    <Inspector
      key={selected?.id}
      source={source.data}
      loading={!!selected && source.isPending}
      error={source.error}
      retry={() => void source.refetch()}
      choose={selectFile}
    />
  );

  const empty = files.isPending ? (
    <LoadingState label="Loading snapshot" />
  ) : (
    <div className="explorer-empty">
      <FileCode2 size={24} />
      <h2>{rawFile ? 'File unavailable' : 'Select a file'}</h2>
      <p>
        {rawFile
          ? 'This file is not part of this snapshot.'
          : 'Choose an indexed file to view its source and dependencies.'}
      </p>
      {rawFile && (
        <Button
          variant="outline"
          onClick={() => {
            setParams({});
            setMobilePane('files');
          }}
        >
          Back to files
        </Button>
      )}
    </div>
  );

  const selectedHeader = selected && (
    <div className="selected-file">
      <div className="min-w-0">
        <h2 title={basename(selected.path)}>{basename(selected.path)}</h2>
        <code title={selected.path}>{selected.path}</code>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">
        {humanize(selected.language)}
      </span>
      {!desktop && tablet && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm">
              <Info />
              Details
            </Button>
          </SheetTrigger>
          <SheetContent className="overflow-y-auto">
            <SheetHeader>
              <SheetTitle>File evidence</SheetTitle>
              <SheetDescription>{selected.path}</SheetDescription>
            </SheetHeader>
            {inspector}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );

  const main = selected ? (
    <section className="center-panel">
      {selectedHeader}
      <Tabs
        value={view}
        onValueChange={(value) => changeView(value as 'source' | 'graph')}
        className="source-tabs"
      >
        <div className="source-tabs-bar">
          <TabsList aria-label="File view">
            <TabsTrigger value="source">Source</TabsTrigger>
            <TabsTrigger value="graph">Graph</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="source">
          {view === 'source' && sourcePanel}
        </TabsContent>
        <TabsContent value="graph">
          {view === 'graph' && graphPanel}
        </TabsContent>
      </Tabs>
    </section>
  ) : (
    empty
  );

  return (
    <div className="page explore-page">
      <PageHeading
        title="Explore"
        subtitle="Inspect source and follow indexed dependencies."
      >
        {selected && (
          <Button variant="outline" asChild>
            <Link to={impactLink(id, selected.id)}>
              <Route />
              Analyze impact
            </Link>
          </Button>
        )}
      </PageHeading>
      <div className="explorer-panels">
        {desktop ? (
          <ResizablePanelGroup orientation="horizontal">
            <ResizablePanel defaultSize="24%" minSize="17%">
              {browser}
            </ResizablePanel>
            <ResizableHandle aria-label="Resize file browser" withHandle />
            <ResizablePanel defaultSize="50%" minSize="33%">
              {main}
            </ResizablePanel>
            <ResizableHandle aria-label="Resize details" withHandle />
            <ResizablePanel defaultSize="26%" minSize="18%">
              {inspector}
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : tablet ? (
          <div className="tablet-explorer">
            <div>{browser}</div>
            <div>{main}</div>
          </div>
        ) : (
          <Tabs
            value={mobilePane ?? view}
            onValueChange={(value) => {
              if (value === 'files' || value === 'details')
                setMobilePane(value);
              else {
                setMobilePane(null);
                changeView(value as 'source' | 'graph');
              }
            }}
          >
            <TabsList
              className="mobile-explorer-tabs"
              aria-label="Explorer panels"
            >
              <TabsTrigger value="files">Files</TabsTrigger>
              <TabsTrigger value="source" disabled={!selected}>
                Source
              </TabsTrigger>
              <TabsTrigger value="graph" disabled={!selected}>
                Graph
              </TabsTrigger>
              <TabsTrigger value="details" disabled={!selected}>
                Details
              </TabsTrigger>
            </TabsList>
            <TabsContent value="files">{browser}</TabsContent>
            <TabsContent value="source">
              {selected ? (
                <>
                  {selectedHeader}
                  {!mobilePane && view === 'source' && sourcePanel}
                </>
              ) : (
                empty
              )}
            </TabsContent>
            <TabsContent value="graph">
              {selected ? (
                <>
                  {selectedHeader}
                  {!mobilePane && view === 'graph' && graphPanel}
                </>
              ) : (
                empty
              )}
            </TabsContent>
            <TabsContent value="details">{inspector}</TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
