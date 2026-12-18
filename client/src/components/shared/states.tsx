import {
  AlertCircle,
  ArrowLeft,
  Clock3,
  FolderOpen,
  LoaderCircle,
  CircleCheck,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, type Status } from '@/lib/api';
import { humanize, number } from '@/lib/format';

const statusIcons = {
  ready: CircleCheck,
  failed: AlertCircle,
  queued: Clock3,
  indexing: LoaderCircle,
  deleting: Trash2,
};

export function StatusBadge({ status }: { status: Status }) {
  const Icon = statusIcons[status];
  return (
    <Badge variant="outline" className={`status-pill status-${status}`}>
      <Icon className="size-3" />
      {humanize(status)}
    </Badge>
  );
}

export function ErrorPanel({
  error,
  retry,
  title = 'Something went wrong',
}: {
  error: unknown;
  retry?: () => void;
  title?: string;
}) {
  const problem = error instanceof ApiError ? error : null;
  const hint =
    problem?.retryAt && problem.retryAt > Date.now()
      ? ` Try again after ${new Date(problem.retryAt).toLocaleTimeString()}.`
      : '';
  return (
    <Alert variant="destructive" role="status">
      <AlertCircle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>
          {problem?.message ?? 'Atlas could not complete this request.'}
          {hint}
        </p>
        {problem?.requestId && (
          <small className="font-mono break-all">
            Request ID {problem.requestId}
          </small>
        )}
        {retry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 w-fit"
            onClick={retry}
          >
            Try again
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function LoadingState({
  label = 'Loading workspace',
}: {
  label?: string;
}) {
  return (
    <div className="space-y-4" role="status" aria-label={label}>
      <Skeleton className="h-9 w-56 max-w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  patterned = false,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  patterned?: boolean;
}) {
  return (
    <div className={`empty-state ${patterned ? 'atlas-dots' : ''}`}>
      <span className="empty-icon">
        <FolderOpen size={22} />
      </span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function RepoMissing() {
  return (
    <EmptyState
      title="Repository unavailable"
      action={
        <Button asChild variant="outline">
          <Link to="/repositories">
            <ArrowLeft /> Repositories
          </Link>
        </Button>
      }
    >
      This snapshot may have been removed or you may no longer have access.
    </EmptyState>
  );
}

export function PageHeading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div className="min-w-0">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}

export function Metrics({
  items,
}: {
  items: { label: string; value: number; icon: ReactNode }[];
}) {
  return (
    <div className="metric-grid">
      {items.map(({ label, value, icon }) => (
        <Card key={label} className="metric">
          <div className="metric-label">
            {label}
            <span>{icon}</span>
          </div>
          <strong>{number(value)}</strong>
        </Card>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const limit = Math.ceil(total / size);
  if (limit <= 1) return null;
  return (
    <nav
      aria-label="Result pages"
      className="flex items-center justify-between gap-2 py-1 text-sm"
    >
      <span className="text-muted-foreground">
        Page {page} of {limit}
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page >= limit}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
