import { lazy, Suspense, useCallback, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  CircleDot,
  FileCode2,
  FlaskConical,
  Network,
  Route,
  Search,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  EmptyState,
  ErrorPanel,
  LoadingState,
  Metrics,
  PageHeading,
  Pagination,
} from '@/components/shared/states';
import { useSnapshot } from '@/features/repositories/repository-layout';
import {
  exploreLink,
  objectId,
  repoPath,
  type FileRow,
  type Impact as ImpactResult,
  type Vertex,
} from '@/lib/api';
import { basename } from '@/lib/format';
import { useData } from '@/lib/queries';

const Graph = lazy(() =>
  import('@/components/shared/graph-view').then(({ GraphView }) => ({
    default: GraphView,
  })),
);

function FileSelector({
  files,
  selected,
  onSelect,
}: {
  files: FileRow[];
  selected?: FileRow;
  onSelect: (file: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const matching = files.filter(({ path }) =>
    path.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setSearch('');
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          type="button"
          className="target-picker"
          disabled={!files.length}
        >
          <FileCode2 />
          <span className="truncate">
            {selected?.path ?? 'Choose a target file'}
          </span>
          <ChevronDown className="ml-auto" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Choose a target file</DialogTitle>
          <DialogDescription>
            Search the indexed file paths in this snapshot.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="search-icon" />
          <Input
            autoFocus
            aria-label="Filter target files"
            placeholder="Filter by file path"
            className="pl-8"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <ul className="picker-results">
          {matching.map((file) => (
            <li key={file.id}>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onSelect(file.id);
                  setOpen(false);
                  setSearch('');
                }}
                title={file.path}
              >
                <FileCode2 />
                <code className="truncate">{file.path}</code>
              </Button>
            </li>
          ))}
        </ul>
        {matching.length === 0 && (
          <p className="muted-empty">No matching files.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Chain({ path, repository }: { path: Vertex[]; repository: string }) {
  const render = (members: Vertex[]) => (
    <ol className="impact-chain" aria-label="Shortest dependency path">
      {members.map((file, index) => (
        <li key={file.id}>
          {index > 0 && <ArrowRight aria-hidden="true" size={12} />}
          <Link to={exploreLink(repository, file.id)} title={file.path}>
            {basename(file.path)}
          </Link>
        </li>
      ))}
    </ol>
  );
  if (path.length <= 4) return render(path);
  return (
    <Collapsible>
      {render(path.slice(0, 1))}
      <CollapsibleTrigger asChild>
        <Button type="button" size="sm" variant="ghost">
          Show {path.length - 1} more steps
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>{render(path)}</CollapsibleContent>
    </Collapsible>
  );
}

export function Impact() {
  const { user, repository } = useSnapshot();
  const id = repository.id;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const fileId = params.get('file');
  const rawPage = params.get('page') ?? '';
  const page = /^[1-9]\d{0,5}$/.test(rawPage) ? Number(rawPage) : 1;
  const files = useData<FileRow[]>(
    user.id,
    ['repo', id, 'files'],
    repoPath(id, '/files'),
  );
  const selected = objectId(fileId)
    ? files.data?.find((file) => file.id === fileId?.toLowerCase())
    : undefined;
  const results = useData<ImpactResult>(
    user.id,
    ['repo', id, 'impact', selected?.id, page],
    selected
      ? repoPath(id, `/impact/${selected.id}?page=${page}&pageSize=25`)
      : null,
  );
  const [depth, setDepth] = useState(2);
  const graphSelect = useCallback(
    (file: string) => navigate(exploreLink(id, file)),
    [navigate, id],
  );
  const labels = results.data && [
    {
      label: 'Potential dependents',
      value: results.data.total,
      icon: <Network />,
    },
    { label: 'Direct', value: results.data.direct, icon: <ArrowDownRight /> },
    { label: 'Transitive', value: results.data.transitive, icon: <Route /> },
    {
      label: 'Potential test files',
      value: results.data.tests,
      icon: <FlaskConical />,
    },
  ];
  return (
    <div className="page impact-page">
      <PageHeading
        title="Change impact"
        subtitle="Potential dependents inferred from indexed static imports."
      />
      <Card className="impact-target">
        <div>
          <label className="font-semibold">Target file</label>
          <p className="text-xs text-muted-foreground">
            Select the file you’re planning to change.
          </p>
        </div>
        <FileSelector
          files={files.data ?? []}
          selected={selected}
          onSelect={(file) => {
            setDepth(2);
            setParams({ file });
          }}
        />
      </Card>
      {files.isError && (
        <ErrorPanel
          error={files.error}
          retry={() => void files.refetch()}
          title="Could not load files"
        />
      )}
      {files.isPending || (selected && results.isPending) ? (
        <LoadingState label="Loading change impact" />
      ) : !selected ? (
        <Card>
          <EmptyState
            title={
              fileId
                ? 'Target file unavailable'
                : files.data?.length === 0
                  ? 'No indexed files'
                  : 'Choose a target file'
            }
          >
            {fileId
              ? 'Choose a file from this snapshot to continue.'
              : files.data?.length === 0
                ? 'This snapshot has no files to analyze.'
                : 'Atlas will trace paths from files that depend on your target.'}
          </EmptyState>
        </Card>
      ) : (
        <>
          {results.isError && (
            <ErrorPanel
              error={results.error}
              retry={() => void results.refetch()}
              title="Could not load impact"
            />
          )}
          {results.data && labels && (
            <>
              <Metrics items={labels} />
              <Card>
                <Tabs
                  key={selected.id}
                  defaultValue="results"
                  className="impact-tabs"
                >
                  <CardHeader className="impact-result-heading">
                    <CardTitle>
                      <CircleDot /> Impact results
                    </CardTitle>
                    <TabsList aria-label="Impact views">
                      <TabsTrigger value="results">Dependents</TabsTrigger>
                      <TabsTrigger value="graph">Nearby dependents</TabsTrigger>
                    </TabsList>
                  </CardHeader>
                  <TabsContent value="results">
                    {results.data.total === 0 ? (
                      <EmptyState title="No dependents detected">
                        No indexed file reaches this target through the
                        dependency graph.
                      </EmptyState>
                    ) : (
                      <>
                        <div className="hidden md:block">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>File</TableHead>
                                <TableHead>Relationship</TableHead>
                                <TableHead>Distance</TableHead>
                                <TableHead>Explanation</TableHead>
                                <TableHead>Test</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {results.data.items.map((item) => (
                                <TableRow key={item.fileId}>
                                  <TableCell>
                                    <Link
                                      className="text-link break-all font-mono text-xs"
                                      to={exploreLink(id, item.fileId)}
                                    >
                                      {item.path}
                                    </Link>
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant={
                                        item.distance === 1
                                          ? 'secondary'
                                          : 'outline'
                                      }
                                    >
                                      {item.distance === 1
                                        ? 'Direct'
                                        : 'Transitive'}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="tabular-nums">
                                    {item.distance}
                                  </TableCell>
                                  <TableCell>
                                    <Chain
                                      path={item.pathToTarget}
                                      repository={id}
                                    />
                                  </TableCell>
                                  <TableCell>
                                    {item.isTest && (
                                      <Badge variant="outline">
                                        Potential test
                                      </Badge>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                        <ul className="divide-y md:hidden">
                          {results.data.items.map((item) => (
                            <li key={item.fileId} className="space-y-2 p-4">
                              <Link
                                className="text-link break-all font-mono text-sm"
                                to={exploreLink(id, item.fileId)}
                              >
                                {item.path}
                              </Link>
                              <p className="text-xs text-muted-foreground">
                                {item.distance === 1 ? 'Direct' : 'Transitive'}{' '}
                                · {item.distance}{' '}
                                {item.distance === 1 ? 'hop' : 'hops'}
                                {item.isTest ? ' · Potential test' : ''}
                              </p>
                              <Chain path={item.pathToTarget} repository={id} />
                            </li>
                          ))}
                        </ul>
                        <CardContent className="pt-2">
                          <Pagination
                            page={page}
                            size={25}
                            total={results.data.total}
                            onChange={(value) =>
                              setParams({
                                file: selected.id,
                                page: String(value),
                              })
                            }
                          />
                        </CardContent>
                      </>
                    )}
                  </TabsContent>
                  <TabsContent value="graph" className="px-4 pb-4">
                    <p className="mb-3 text-xs text-muted-foreground">
                      This bounded neighborhood shows nearby dependents. The
                      full list includes all detected paths. Arrows point from
                      importer to imported file.
                    </p>
                    <Suspense
                      fallback={
                        <LoadingState label="Opening nearby dependents" />
                      }
                    >
                      <Graph
                        owner={user.id}
                        repoId={id}
                        fileId={selected.id}
                        direction="incoming"
                        depth={depth}
                        onDepth={setDepth}
                        select={graphSelect}
                      />
                    </Suspense>
                  </TabsContent>
                </Tabs>
              </Card>
              <p className="coverage-note">
                <ArrowUpRight /> Static import paths describe potential impact.
                Test labels are based on file names and folders.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
