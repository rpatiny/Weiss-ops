import { useSyncExternalStore } from 'react';
import type { CollectionName, EntityOf } from '@/types/models';
import { getSettings, repos, subscribeSettings, type WorkshopSettings } from './db';

/** Assina uma coleção; re-renderiza apenas quando ela muda. */
export function useCollection<K extends CollectionName>(name: K): readonly EntityOf<K>[] {
  const repo = repos[name];
  return useSyncExternalStore(repo.subscribe, repo.getAll, repo.getAll);
}

/** Parâmetros da oficina (taxa de mão de obra, margem, horas/dia) — re-renderiza quando mudam. */
export function useWorkshopSettings(): WorkshopSettings {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}
