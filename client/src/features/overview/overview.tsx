import { useState } from 'react';
import {
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  Braces,
  Compass,
  FileText,
  Info,
  ListTree,
  Network,
  Repeat2,
  Route,
  ScanLine,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { Link } from 'react-router';
import { Bar, BarChart, Cell, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ErrorPanel,
  LoadingState,
  Metrics,
  PageHeading,
  StatusBadge,
} from '@/components/shared/states';
import { DeleteDialog } from '@/features/repositories/actions';
import {
  useSnapshot,
  ZipLabel,
} from '@/features/repositories/repository-layout';
import {
  exploreLink,
  impactLink,
  repoPath,
  type Architecture,
  type FileRow,
} from '@/lib/api';
import { date, humanize, number } from '@/lib/format';
import { useData } from '@/lib/queries';

const chart = {
  fileCount: { label: 'Files', color: 'var(--chart-1)' },
} satisfies ChartConfig;
const colors = [
  '#285C46',
  '#6B9679',
  '#2563A6',
  '#B58A43',
  '#8B739D',
  '#A8B2A8',
];

function Languages({ rows }: { rows: Architecture['languageDistribution'] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <ListTree /> Language distribution
        </CardTitle>
      </CardHeader>
      <CardContent>
        {!rows.length ? (
          <p className="muted-empty">No supported files were indexed.</p>
        ) : (
          <>
            <ChartContainer
              config={chart}
              className="mb-3 hidden w-full sm:block"
              style={{ height: Math.min(200, 34 * rows.length + 28) }}
            >
              <BarChart
                accessibilityLayer
                data={rows
                  .slice(0, 6)
                  .map((row) => ({ ...row, label: humanize(row.language) }))}
                layout="vertical"
                margin={{ left: 5, right: 10 }}
                barSize={13}
              >
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis
                  dataKey="label"
                  type="category"
                  tickLine={false}
                  axisLine={false}
                  width={92}
                  tick={{ fontSize: 11 }}
                />
                <ChartTooltip
                  cursor={false}
                  content={<ChartTooltipContent />}
                />
                <Bar
                  dataKey="fileCount"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={false}
                >
                  {rows.slice(0, 6).map((row, index) => (
                    <Cell
                      key={row.language}
                      fill={colors[index % colors.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
            <ul className="divide-y text-sm">
              {rows.map(({ language, fileCount, lineCount }, index) => (
                <li
                  key={language}
                  className="flex min-w-0 items-center justify-between gap-3 py-2"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: colors[index % colors.length] }}
                    />
                    {humanize(language)}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {number(fileCount)} files · {number(lineCount)} lines
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DegreeList({
  title,
  rows,
  inbound,
  id,
}: {
  title: string;
  rows: Architecture['topIncoming'];
  inbound?: boolean;
  id: string;
}) {
  const Icon = inbound ? ArrowDownLeft : ArrowUpRight;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Icon /> {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ul className="divide-y">
            {rows.map(({ fileId, path, degree }) => (
              <li key={fileId}>
                <Link
                  to={exploreLink(id, fileId)}
                  className="data-link"
                  title={path}
                >
                  <code>{path}</code>
                  <span>{number(degree)}</span>
                  <ArrowRight />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted-empty">No internal dependencies found.</p>
        )}
      </CardContent>
    </Card>
  );
}

export function Overview() {
  const { user, repository } = useSnapshot();
  const { id } = repository;
  const [deleting, setDeleting] = useState(false);
  const architecture = useData<Architecture>(
    user.id,
    ['repo', id, 'architecture'],
    repoPath(id, '/architecture'),
  );
  const diagnostics = architecture.data?.diagnostics ?? [];
  const files = useData<FileRow[]>(
    user.id,
    ['repo', id, 'files'],
    diagnostics.some(({ path }) => path) ? repoPath(id, '/files') : null,
  );
  const fileIds = new Map(files.data?.map((row) => [row.path, row.id]) ?? []);
  const counts = architecture.data?.counts ?? repository.stats;
  const summary =
    architecture.data?.diagnosticSummary ?? repository.diagnosticSummary;
  const warnings =
    summary.unresolvedReferences +
    summary.unsupportedReferences +
    summary.skippedFiles +
    summary.syntaxErrors +
    summary.configWarnings;
  return (
    <div className="page overview-page">
      <PageHeading title={repository.name}>
        <Button asChild variant="outline">
          <Link to={impactLink(id)}>
            <Route />
            Analyze impact
          </Link>
        </Button>
        <Button asChild>
          <Link to={repoPath(id, '/explore')}>
            <Compass />
            Explore files
          </Link>
        </Button>
      </PageHeading>
      <div className="overview-meta">
        <StatusBadge status={repository.status} />
        <ZipLabel />
        <span>Imported {date(repository.createdAt)}</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setDeleting(true)}
          className="ml-auto text-muted-foreground"
        >
          <Trash2 />
          Delete snapshot
        </Button>
      </div>
      {counts && (
        <Metrics
          items={[
            {
              label: 'Indexed files',
              value: counts.fileCount,
              icon: <FileText />,
            },
            {
              label: 'Physical source lines',
              value: counts.lineCount,
              icon: <ScanLine />,
            },
            {
              label: 'Internal dependencies',
              value: counts.edgeCount,
              icon: <Network />,
            },
            { label: 'Symbols', value: counts.symbolCount, icon: <Braces /> },
          ]}
        />
      )}
      {architecture.isError && (
        <ErrorPanel
          error={architecture.error}
          retry={() => void architecture.refetch()}
          title="Could not load architecture"
        />
      )}
      {architecture.isPending ? (
        <LoadingState label="Loading architecture" />
      ) : (
        architecture.data && (
          <>
            <div className="overview-grid distribution">
              <Languages rows={architecture.data.languageDistribution} />
              <Card>
                <CardHeader>
                  <CardTitle>
                    <TriangleAlert /> Structural diagnostics
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="diagnostic-counts">
                    {(
                      [
                        ['Unresolved references', summary.unresolvedReferences],
                        ['External references', summary.externalReferences],
                        [
                          'Unsupported references',
                          summary.unsupportedReferences,
                        ],
                        ['Skipped files', summary.skippedFiles],
                        ['Syntax diagnostics', summary.syntaxErrors],
                        ['Configuration warnings', summary.configWarnings],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{number(value)}</dd>
                      </div>
                    ))}
                  </dl>
                  {warnings === 0 && (
                    <p className="muted-empty mt-4">
                      No structural warnings detected.
                    </p>
                  )}
                  <p className="coverage-note">
                    <Info /> External references identify packages or built-ins
                    outside this snapshot.
                  </p>
                </CardContent>
              </Card>
            </div>
            <div className="overview-grid">
              <DegreeList
                title="Most depended-on"
                rows={architecture.data.topIncoming}
                inbound
                id={id}
              />
              <DegreeList
                title="Most dependencies"
                rows={architecture.data.topOutgoing}
                id={id}
              />
            </div>
            <Card>
              <CardHeader>
                <CardTitle>
                  <Repeat2 /> Circular dependency groups{' '}
                  {architecture.data.cycleGroups.length > 0 && (
                    <Badge variant="outline" className="warning-badge">
                      {architecture.data.cycleGroups.length}
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {architecture.data.cycleGroups.length ? (
                  <ul className="space-y-3">
                    {architecture.data.cycleGroups.map((group, index) => (
                      <li
                        className="cycle-group"
                        key={group.map((member) => member.id).join(':')}
                      >
                        <strong>Group {index + 1}</strong>
                        {group.map((member) => (
                          <Button
                            key={member.id}
                            size="sm"
                            variant="outline"
                            asChild
                          >
                            <Link
                              className="max-w-full"
                              title={member.path}
                              to={exploreLink(id, member.id)}
                            >
                              <code className="truncate">{member.path}</code>
                            </Link>
                          </Button>
                        ))}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted-empty">
                    No circular groups detected in the indexed graph.
                  </p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <Info /> Diagnostic details
                </CardTitle>
              </CardHeader>
              <CardContent>
                {diagnostics.length ? (
                  <ul className="divide-y">
                    {diagnostics.map((item, index) => {
                      const file = item.path
                        ? fileIds.get(item.path)
                        : undefined;
                      return (
                        <li key={index} className="space-y-1 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">{item.code}</Badge>
                            <span>{item.message}</span>
                          </div>
                          {item.path &&
                            (file ? (
                              <Link
                                className="text-link break-all font-mono text-xs"
                                to={exploreLink(id, file, item.line)}
                              >
                                {item.path}
                                {item.line ? `:${item.line}` : ''}
                              </Link>
                            ) : (
                              <code className="break-all text-xs">
                                {item.path}
                                {item.line ? `:${item.line}` : ''}
                              </code>
                            ))}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="muted-empty">
                    No diagnostic details were recorded.
                  </p>
                )}
              </CardContent>
            </Card>
            <p className="coverage-note">
              <Info /> Findings reflect the indexed static snapshot.{' '}
              {number(summary.skippedFiles)} archive file
              {summary.skippedFiles === 1 ? ' was' : 's were'} skipped.
            </p>
          </>
        )
      )}
      {deleting && (
        <DeleteDialog
          owner={user.id}
          repository={repository}
          close={() => setDeleting(false)}
        />
      )}
    </div>
  );
}
