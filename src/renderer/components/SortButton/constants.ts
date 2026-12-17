import { SortDirection, SortKey } from './types';

export const DIRECTIONAL_KEYS: SortKey[] = [
  'name',
  'lastChanged',
  'difficulty',
];

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'favorite', label: 'Favorite' },
  { key: 'lastChanged', label: 'Last changed' },
  { key: 'difficulty', label: 'Difficulty' },
];

export function defaultDirectionForKey(key: SortKey): SortDirection {
  return key === 'lastChanged' ? 'desc' : 'asc';
}
