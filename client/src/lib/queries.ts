import {
  MutationCache,
  QueryCache,
  QueryClient,
  useQuery,
} from '@tanstack/react-query';
import {
  api,
  ApiError,
  repoPath,
  type Page,
  type Repository,
  type RepositoryDetail,
  type Status,
  type User,
} from './api';

const sessionKey = ['session'] as const;
export const privateKey = (owner: string, ...parts: readonly unknown[]) =>
  ['private', owner, ...parts] as const;
export const active = (status: Status) =>
  status === 'queued' || status === 'indexing' || status === 'deleting';
const unauthorized = (error: unknown) =>
  error instanceof ApiError && error.status === 401;
const transient = (error: unknown) =>
  error instanceof ApiError && (error.status === 0 || error.status >= 500);

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.queryKey[0] === 'private' && unauthorized(error))
        void changeSession(null);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.options.meta?.private && unauthorized(error))
        void changeSession(null);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, error) => count === 0 && transient(error),
    },
    mutations: { retry: false },
  },
});

export async function changeSession(user: User | null) {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ queryKey: ['private'] });
  queryClient.setQueryData(sessionKey, user);
}

export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      try {
        return await api<User>('/auth/me', { signal });
      } catch (error) {
        if (unauthorized(error)) return null;
        throw error;
      }
    },
  });
}

export function useData<T>(
  owner: string,
  parts: readonly unknown[],
  url: string | null,
) {
  return useQuery({
    queryKey: privateKey(owner, ...parts),
    enabled: url !== null,
    queryFn: ({ signal }) =>
      url
        ? api<T>(url, { signal })
        : Promise.reject(new Error('Query is disabled')),
  });
}

export function useRepositories(owner: string) {
  return useQuery({
    queryKey: privateKey(owner, 'repositories'),
    queryFn: ({ signal }) => api<Page<Repository>>('/repositories', { signal }),
    refetchInterval: ({ state }) =>
      !state.error && state.data?.items.some((row) => active(row.status))
        ? 2000
        : false,
  });
}

export function useRepository(owner: string, id: string | null, poll = true) {
  return useQuery({
    queryKey: privateKey(owner, 'repo', id, 'detail'),
    enabled: id !== null,
    queryFn: ({ signal }) =>
      id
        ? api<RepositoryDetail>(repoPath(id), { signal })
        : Promise.reject(new Error('Query is disabled')),
    refetchInterval: ({ state }) =>
      poll && !state.error && state.data && active(state.data.status)
        ? 2000
        : false,
  });
}
