import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  FileCode2,
  FolderClosed,
  FolderOpen,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ErrorPanel,
  LoadingState,
  Pagination,
} from '@/components/shared/states';
import {
  repoPath,
  type FileRow,
  type Page,
  type SearchResult,
  type SearchScope,
} from '@/lib/api';
import { humanize } from '@/lib/format';
import { useData } from '@/lib/queries';

type SelectFile = (id: string, line?: number) => void;
type Entry = {
  name: string;
  path: string;
  file?: FileRow;
  children: Map<string, Entry>;
};

function tree(files: FileRow[]) {
  const root = new Map<string, Entry>();
  for (const file of files) {
    let children = root;
    const parts = file.path.split('/');
    let path = '';
    parts.forEach((name, index) => {
      path = path ? `${path}/${name}` : name;
      let entry = children.get(name);
      if (!entry) {
        entry = { name, path, children: new Map() };
        children.set(name, entry);
      }
      if (index === parts.length - 1) entry.file = file;
      children = entry.children;
    });
  }
  return root;
}

function Entries({
  entries,
  selected,
  choose,
}: {
  entries: Map<string, Entry>;
  selected?: FileRow;
  choose: SelectFile;
}) {
  const ordered = [...entries.values()].sort(
    (a, b) => Number(!!a.file) - Number(!!b.file) || (a.name < b.name ? -1 : 1),
  );
  return (
    <ul>
      {ordered.map((entry) => (
        <li key={entry.path}>
          <TreeEntry entry={entry} selected={selected} choose={choose} />
        </li>
      ))}
    </ul>
  );
}

function TreeEntry({
  entry,
  selected,
  choose,
}: {
  entry: Entry;
  selected?: FileRow;
  choose: SelectFile;
}) {
  const ancestor = !!selected?.path.startsWith(entry.path + '/');
  const [open, setOpen] = useState(ancestor);
  useEffect(() => {
    if (ancestor) setOpen(true);
  }, [ancestor, selected?.id]);
  if (entry.file) {
    const file = entry.file;
    return (
      <Button
        type="button"
        variant="ghost"
        aria-current={selected?.id === file.id ? 'true' : undefined}
        className="tree-row tree-file"
        title={file.path}
        onClick={() => choose(file.id)}
      >
        <FileCode2 />
        <span>{entry.name}</span>
      </Button>
    );
  }
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="tree-row"
          title={entry.path}
        >
          <ChevronRight
            className={open ? 'tree-chevron open' : 'tree-chevron'}
          />
          {open ? <FolderOpen /> : <FolderClosed />}
          <span>{entry.name}</span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="tree-nested">
        <Entries entries={entry.children} selected={selected} choose={choose} />
      </CollapsibleContent>
    </Collapsible>
  );
}

export function FileBrowser({
  owner,
  repoId,
  files,
  selected,
  choose,
}: {
  owner: string;
  repoId: string;
  files: FileRow[];
  selected?: FileRow;
  choose: SelectFile;
}) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [page, setPage] = useState(1);
  const entries = useMemo(() => tree(files), [files]);
  const term = search.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(term), 350);
    return () => window.clearTimeout(timer);
  }, [term]);
  const enabled = term.length >= 2 && term === debounced;
  const params = new URLSearchParams({
    q: term,
    scope,
    page: String(page),
    pageSize: '25',
  });
  const matches = useData<Page<SearchResult>>(
    owner,
    ['repo', repoId, 'search', term, scope, page],
    enabled ? repoPath(repoId, `/search?${params}`) : null,
  );
  return (
    <section className="file-browser" aria-label="File browser">
      <div className="panel-head">
        <h2>Files</h2>
        <span>{files.length}</span>
      </div>
      <div className="file-search">
        <div className="relative">
          <Search className="search-icon" />
          <Input
            aria-label="Search files"
            maxLength={120}
            placeholder="Search files or code"
            className="pl-8"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          value={scope}
          onValueChange={(value) => {
            setScope(value as SearchScope);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Search scope" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(['all', 'path', 'symbol', 'content'] as const).map((item) => (
              <SelectItem key={item} value={item}>
                {humanize(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="file-results">
        {!term ? (
          files.length ? (
            <Entries entries={entries} selected={selected} choose={choose} />
          ) : (
            <p className="muted-empty">No files were indexed.</p>
          )
        ) : term.length < 2 ? (
          <p className="muted-empty">Enter at least two characters.</p>
        ) : !enabled || matches.isPending ? (
          <p role="status" className="muted-empty">
            Searching snapshot…
          </p>
        ) : matches.isError ? (
          <ErrorPanel
            error={matches.error}
            retry={() => void matches.refetch()}
            title="Search failed"
          />
        ) : !matches.data?.items.length ? (
          <p className="muted-empty">No matches found.</p>
        ) : (
          <>
            <p className="search-count">
              {matches.data.total}{' '}
              {matches.data.total === 1 ? 'match' : 'matches'}
            </p>
            <ul className="space-y-1">
              {matches.data.items.map((item, index) => (
                <li key={`${item.fileId}:${item.kind}:${index}`}>
                  <Button
                    variant="ghost"
                    type="button"
                    className="search-result"
                    title={item.path}
                    onClick={() => choose(item.fileId, item.line)}
                  >
                    <code>{item.path}</code>
                    <small>
                      {humanize(item.kind)}
                      {item.line ? ` · Line ${item.line}` : ''}
                      {item.symbol ? ` · ${item.symbol}` : ''}
                    </small>
                    {item.snippet && (
                      <code className="search-snippet">{item.snippet}</code>
                    )}
                  </Button>
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              size={25}
              total={matches.data.total}
              onChange={setPage}
            />
          </>
        )}
      </div>
    </section>
  );
}
