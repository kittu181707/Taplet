export type Preview = { name: string; category: string; provider: string };

let current: Preview[] | undefined;
let refreshed = 0;
let pending: Promise<Preview[]> | undefined;

export function cachedTools() {
  return current;
}

// Share the launcher's preload with the shelf, even when it opens mid-request.
export function preloadTools() {
  if (current && Date.now() - refreshed < 300_000)
    return Promise.resolve(current);
  return (pending ??= fetch("/catalog-preview")
    .then(async (response) => {
      if (!response.ok) return [];
      const rows: Preview[] = await response.json();
      if (!Array.isArray(rows) || !rows.length) return [];
      current = rows;
      refreshed = Date.now();
      return rows;
    })
    .catch(() => [])
    .finally(() => {
      pending = undefined;
    }));
}
