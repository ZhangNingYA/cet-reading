const legacyStoragePrefix = 'cet-reading:completed:';

function legacyStorageKey(board: string) {
  return `${legacyStoragePrefix}${board}`;
}

function readLegacyIds(board: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(legacyStorageKey(board)) || '[]');
    if (!Array.isArray(value)) return new Set<string>();
    return new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0));
  } catch {
    return new Set<string>();
  }
}

export function createReadingCompletionStore(apiBase: string, board: string) {
  const completed = new Set<string>();

  async function save(itemId: string) {
    const response = await fetch(`${apiBase}/api/reading-completions/${encodeURIComponent(board)}/${encodeURIComponent(itemId)}`, {
      method: 'PUT', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error('Reading completion request failed');
  }

  async function load() {
    try {
      const response = await fetch(`${apiBase}/api/reading-completions/${encodeURIComponent(board)}`, {
        cache: 'no-store', signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('Reading completion request failed');
      const data = await response.json() as { completions?: Array<{ itemId?: unknown }> };
      for (const completion of data.completions ?? []) {
        if (typeof completion.itemId === 'string' && completion.itemId) completed.add(completion.itemId);
      }
      let migrated = true;
      for (const itemId of readLegacyIds(board)) {
        if (!completed.has(itemId)) {
          completed.add(itemId);
          try { await save(itemId); } catch { migrated = false; }
        }
      }
      if (migrated) {
        try { localStorage.removeItem(legacyStorageKey(board)); } catch { /* Storage is optional. */ }
      }
    } catch {
      // Keep a previously recorded local value visible until the server is reachable.
      for (const itemId of readLegacyIds(board)) completed.add(itemId);
    }
    return completed;
  }

  return {
    has: (itemId: string) => completed.has(itemId),
    load,
    unmark: async (itemId: string) => {
      const response = await fetch(`${apiBase}/api/reading-completions/${encodeURIComponent(board)}/${encodeURIComponent(itemId)}`, { method:'DELETE', signal:AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('Reading completion update failed');
      completed.delete(itemId);
    },
    mark: async (itemId: string) => {
      if (completed.has(itemId)) return false;
      completed.add(itemId);
      try {
        await save(itemId);
      } catch (error) {
        completed.delete(itemId);
        throw error;
      }
      return true;
    },
  };
}
