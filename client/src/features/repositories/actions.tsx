import { useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Archive, Upload, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ErrorPanel } from '@/components/shared/states';
import { api, repoPath, type Repository, type Status } from '@/lib/api';
import { privateKey, queryClient } from '@/lib/queries';
import { bytes } from '@/lib/format';

export const canDelete = (status: Status) =>
  status === 'ready' || status === 'failed' || status === 'deleting';

export function ImportDialog({
  owner,
  close,
}: {
  owner: string;
  close: () => void;
}) {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (data: FormData) =>
      api<{ id: string; status: 'queued' | 'ready' }>('/repositories/import', {
        method: 'POST',
        body: data,
      }),
    meta: { private: true },
    onSuccess: ({ id, status }) => {
      void queryClient.invalidateQueries({
        queryKey: privateKey(owner, 'repositories'),
      });
      toast.success(
        status === 'ready'
          ? 'Opened the existing snapshot'
          : 'ZIP accepted for indexing',
      );
      close();
      navigate(repoPath(id, '/overview'));
    },
    onError: (failure) => toast.error(failure.message),
  });
  function choose(files: FileList | null) {
    if (upload.isPending) return;
    upload.reset();
    if (!files?.length) return;
    const selected = files.item(0);
    setFile(null);
    if (files.length !== 1 || !selected || !/\.zip$/i.test(selected.name))
      setError('Choose one ZIP file.');
    else if (selected.size > 10 * 1024 * 1024 || selected.size === 0)
      setError('Choose a nonempty ZIP of up to 10 MiB.');
    else {
      setFile(selected);
      setError('');
    }
    if (input.current) input.current.value = '';
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || upload.isPending) return;
    const name = String(
      new FormData(event.currentTarget).get('name') ?? '',
    ).trim();
    const data = new FormData();
    data.append('archive', file);
    if (name) data.append('name', name);
    upload.mutate(data);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !upload.isPending) close();
      }}
    >
      <DialogContent showCloseButton={!upload.isPending}>
        <DialogHeader>
          <DialogTitle>Import a repository ZIP</DialogTitle>
          <DialogDescription>
            Atlas indexes JavaScript and TypeScript and retains supported text
            files for inspection.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <input
            className="sr-only"
            tabIndex={-1}
            type="file"
            id="archive"
            aria-label="ZIP archive"
            ref={input}
            accept=".zip,application/zip"
            onChange={(event) => choose(event.target.files)}
          />
          <Button
            type="button"
            variant="outline"
            className={`drop-zone ${dragging ? 'dragging' : ''}`}
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              choose(event.dataTransfer.files);
            }}
            disabled={upload.isPending}
          >
            <Upload />
            <span>Choose ZIP file or drop it here</span>
            <small>One ZIP · Up to 10 MiB</small>
          </Button>
          {file && (
            <div className="chosen-file">
              <Archive size={17} />
              <span className="min-w-0 flex-1 truncate" title={file.name}>
                {file.name}
              </span>
              <small>{bytes(file.size)}</small>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove selected file"
                disabled={upload.isPending}
                onClick={() => {
                  setFile(null);
                  upload.reset();
                }}
              >
                <X />
              </Button>
            </div>
          )}
          {error && (
            <p role="status" className="field-error">
              {error}
            </p>
          )}
          <div className="form-field">
            <Label htmlFor="repository-name">
              Repository name{' '}
              <span className="text-muted-foreground font-normal">
                (optional)
              </span>
            </Label>
            <Input
              id="repository-name"
              name="name"
              maxLength={120}
              disabled={upload.isPending}
              placeholder="ZIP import"
            />
          </div>
          <p className="privacy-note">
            Only upload code you are authorized to share. Filename filtering
            cannot detect every secret. Remove secrets before uploading.
          </p>
          {upload.isPending && (
            <Progress aria-label="Uploading ZIP" className="indeterminate" />
          )}
          {upload.isError && (
            <ErrorPanel error={upload.error} title="Upload failed" />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={upload.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!file || upload.isPending}>
              {upload.isPending ? 'Uploading…' : 'Import ZIP'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({
  repository,
  owner,
  close,
}: {
  repository: Repository;
  owner: string;
  close: () => void;
}) {
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () =>
      api<{ deleted: boolean }>(repoPath(repository.id), { method: 'DELETE' }),
    meta: { private: true },
    onSuccess: async () => {
      const queryKey = privateKey(owner, 'repo', repository.id);
      await queryClient.cancelQueries({ queryKey });
      navigate('/repositories', { replace: true });
      queryClient.removeQueries({ queryKey });
      void queryClient.invalidateQueries({
        queryKey: privateKey(owner, 'repositories'),
      });
      toast.success('Repository deleted');
      close();
    },
  });
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) close();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {repository.status === 'deleting'
              ? 'Finish deleting repository?'
              : 'Delete repository?'}
          </AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            “{repository.name}” and its indexed files will be permanently
            removed from Atlas.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.isError && (
          <ErrorPanel error={remove.error} title="Deletion failed" />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(event) => {
              event.preventDefault();
              remove.mutate();
            }}
          >
            {remove.isPending ? 'Deleting…' : 'Delete repository'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
