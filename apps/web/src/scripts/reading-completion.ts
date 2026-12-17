const storagePrefix = 'cet-reading:completed:';

function storageKey(board: string) {
  return `${storagePrefix}${board}`;
}

function readIds(board: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(board)) || '[]');
    if (!Array.isArray(value)) return new Set<string>();
    return new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0));
  } catch {
    return new Set<string>();
  }
}

export function createReadingCompletionStore(board: string) {
  const completed = readIds(board);

  function persist() {
    try {
      localStorage.setItem(storageKey(board), JSON.stringify([...completed]));
    } catch {
      // Completion is a local enhancement and remains available for this page load.
    }
  }

  return {
    has: (itemId: string) => completed.has(itemId),
    mark: (itemId: string) => {
      if (completed.has(itemId)) return false;
      completed.add(itemId);
      persist();
      return true;
    },
  };
}
