import { useState } from 'react';
import { Archive, ArrowLeft, Trash2 } from 'lucide-react';
import { Link, Outlet, useOutletContext, useParams } from 'react-router';
import { useUser } from '@/app/shell';
import {
  ErrorPanel,
  LoadingState,
  PageHeading,
  RepoMissing,
  StatusBadge,
} from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  ApiError,
  objectId,
  repoPath,
  type RepositoryDetail,
  type User,
} from '@/lib/api';
import { bytes, humanize, number } from '@/lib/format';
import { active, useRepository } from '@/lib/queries';
import { canDelete, DeleteDialog } from './actions';

export type RepositoryContext = { user: User; repository: RepositoryDetail };
export function useSnapshot() {
  return useOutletContext<RepositoryContext>();
}

function StatusScreen({ user, repository }: RepositoryContext) {
  const [deleting, setDeleting] = useState(false);
  const job = active(repository.status);
  const { filesDiscovered, filesIndexed, bytesIndexed } = repository.counters;
  const metrics = [
    ['Files discovered', number(filesDiscovered)],
    ['Files indexed', number(filesIndexed)],
    ['Text indexed', bytes(bytesIndexed)],
    ['Files skipped', number(repository.diagnosticSummary.skippedFiles)],
  ];
  return (
    <div className="page">
      <PageHeading title={repository.name} subtitle="ZIP snapshot">
        <StatusBadge status={repository.status} />
        {canDelete(repository.status) && (
          <Button variant="outline" onClick={() => setDeleting(true)}>
            <Trash2 />
            {repository.status === 'deleting' ? 'Finish deletion' : 'Delete'}
          </Button>
        )}
      </PageHeading>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>
            {repository.status === 'deleting'
              ? 'Deleting snapshot'
              : repository.status === 'failed'
                ? 'Import failed'
                : 'Indexing repository'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {job && (
            <div className="space-y-3" aria-live="polite">
              <p>{humanize(repository.stage)}</p>
              <Progress
                aria-label={humanize(repository.stage)}
                className="indeterminate"
              />
            </div>
          )}
          {repository.error && (
            <div role="status" className="status-failure">
              <strong>{repository.error.message}</strong>
              <p className="font-mono text-xs">{repository.error.code}</p>
            </div>
          )}
          {repository.duplicateOf && (
            <Button asChild variant="outline">
              <Link to={repoPath(repository.duplicateOf, '/overview')}>
                Open existing snapshot
              </Link>
            </Button>
          )}
          <dl className="status-counts">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {repository.status === 'failed' && (
            <p className="text-muted-foreground">
              To try again, upload a ZIP from Repositories.
            </p>
          )}
          <Button variant="ghost" asChild>
            <Link to="/repositories">
              <ArrowLeft /> Repositories
            </Link>
          </Button>
        </CardContent>
      </Card>
      {deleting && (
        <DeleteDialog
          repository={repository}
          owner={user.id}
          close={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export function RepositoryLayout() {
  const user = useUser();
  const { id } = useParams();
  const valid = objectId(id);
  const query = useRepository(user.id, valid && id ? id : null);
  if (!valid || (query.error instanceof ApiError && query.error.status === 404))
    return <RepoMissing />;
  if (query.isPending) return <LoadingState label="Loading repository" />;
  if (!query.data)
    return (
      <ErrorPanel error={query.error} retry={() => void query.refetch()} />
    );
  return (
    <>
      {query.isError && (
        <ErrorPanel
          error={query.error}
          retry={() => void query.refetch()}
          title="Could not refresh snapshot"
        />
      )}
      {query.data.status === 'ready' ? (
        <Outlet
          key={query.data.id}
          context={{ user, repository: query.data }}
        />
      ) : (
        <StatusScreen user={user} repository={query.data} />
      )}
    </>
  );
}

export function ZipLabel() {
  return (
    <span className="inline-flex items-center gap-2">
      <Archive size={15} /> ZIP snapshot
    </span>
  );
}
