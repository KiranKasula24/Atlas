import { useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router';
import { useUser } from '@/app/shell';
import {
  EmptyState,
  ErrorPanel,
  LoadingState,
  PageHeading,
  StatusBadge,
} from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { repoPath, type Repository } from '@/lib/api';
import { date } from '@/lib/format';
import { active, useRepositories } from '@/lib/queries';
import { canDelete, DeleteDialog, ImportDialog } from './actions';

function RowActions({
  row,
  onDelete,
}: {
  row: Repository;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button asChild size="sm" variant="ghost">
        <Link
          to={repoPath(row.id, '/overview')}
          aria-label={`Open ${row.name}`}
        >
          Open <ArrowUpRight />
        </Link>
      </Button>
      {canDelete(row.status) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Actions for ${row.name}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 />
              {row.status === 'deleting' ? 'Finish deletion' : 'Delete'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export function Library() {
  const user = useUser();
  const repos = useRepositories(user.id);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Repository | null>(null);
  const rows = repos.data?.items ?? [];
  const importButton = (
    <Button onClick={() => setImporting(true)}>
      <Plus />
      Import ZIP
    </Button>
  );
  return (
    <div className="page">
      <PageHeading
        title="Repositories"
        subtitle="Browse and manage your private repository snapshots."
      >
        {importButton}
      </PageHeading>
      {repos.isPending ? (
        <LoadingState label="Loading repositories" />
      ) : (
        <>
          {repos.isError && (
            <ErrorPanel
              error={repos.error}
              retry={() => void repos.refetch()}
              title="Could not load repositories"
            />
          )}
          {repos.data && (
            <>
              <div className="library-meta">
                <span>{repos.data.total} / 5 snapshots</span>
                {rows.some((row) => active(row.status)) && (
                  <span>Updating active snapshots</span>
                )}
              </div>
              {rows.length === 0 ? (
                <Card className="overflow-hidden p-0">
                  <EmptyState
                    patterned
                    title="Import your first repository"
                    action={importButton}
                  >
                    Add a ZIP to inspect its files, dependencies, and potential
                    change impact.
                  </EmptyState>
                </Card>
              ) : (
                <Card className="library-table p-0">
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Repository</TableHead>
                          <TableHead>Source</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Created</TableHead>
                          <TableHead>Updated</TableHead>
                          <TableHead>
                            <span className="sr-only">Actions</span>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell className="min-w-0">
                              <Link
                                to={repoPath(row.id, '/overview')}
                                title={row.name}
                                className="repo-name"
                              >
                                {row.name}
                              </Link>
                            </TableCell>
                            <TableCell>
                              <span className="inline-flex items-center gap-2 text-muted-foreground">
                                <Archive size={15} />
                                ZIP
                              </span>
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={row.status} />
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {date(row.createdAt)}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {date(row.updatedAt)}
                            </TableCell>
                            <TableCell>
                              <RowActions
                                row={row}
                                onDelete={() => setDeleting(row)}
                              />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <ul className="divide-y md:hidden">
                    {rows.map((row) => (
                      <li key={row.id} className="space-y-2 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            className="min-w-0 truncate font-semibold"
                            title={row.name}
                            to={repoPath(row.id, '/overview')}
                          >
                            {row.name}
                          </Link>
                          <StatusBadge status={row.status} />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            ZIP · Updated {date(row.updatedAt)}
                          </span>
                          <RowActions
                            row={row}
                            onDelete={() => setDeleting(row)}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </>
      )}
      {importing && (
        <ImportDialog owner={user.id} close={() => setImporting(false)} />
      )}
      {deleting && (
        <DeleteDialog
          owner={user.id}
          repository={deleting}
          close={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
