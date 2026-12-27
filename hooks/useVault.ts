import { useCallback, useEffect, useState } from 'react';
import {
  archiveExpiredTempLinks,
  getVaultSnapshot,
  subscribeVaultChanges,
} from '@/lib/db';
import type { Folder, LinkItem } from '@/lib/types';

export interface VaultState {
  links: LinkItem[];
  folders: Folder[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useVault(): VaultState {
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (runExpirySweep = false) => {
    try {
      if (runExpirySweep) {
        await archiveExpiredTempLinks();
      }
      const snapshot = await getVaultSnapshot();
      setLinks(snapshot.links);
      setFolders(snapshot.folders.filter((f) => !f.deletedAt));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vault data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
    const unsubscribe = subscribeVaultChanges(() => {
      void load(false);
    });
    return unsubscribe;
  }, [load]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  return { links, folders, loading, error, refresh };
}
