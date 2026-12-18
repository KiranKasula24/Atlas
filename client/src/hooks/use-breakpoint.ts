import { useSyncExternalStore } from 'react';

export function useBreakpoint(minWidth: number) {
  const media = `(min-width: ${minWidth}px)`;
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(media);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => window.matchMedia(media).matches,
  );
}
