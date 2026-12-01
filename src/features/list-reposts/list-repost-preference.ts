export const HIDDEN_REPOST_DISPLAY_MODES = [
  'hidden',
  'divider',
  'social-context',
] as const;

export type HiddenRepostDisplayMode =
  (typeof HIDDEN_REPOST_DISPLAY_MODES)[number];

export interface ListRepostPreferences {
  showReposts: boolean;
  hideAds: boolean;
  hiddenRepostDisplayMode: HiddenRepostDisplayMode;
  allowedReposters: ReadonlySet<string>;
}

export type ListRepostPreferenceChange = Partial<Omit<ListRepostPreferences, 'allowedReposters'>> & {
  reposterChanges?: ReadonlyMap<string, boolean>;
};
export type ListRepostPreferenceListener = (
  change: ListRepostPreferenceChange,
) => void;

export const DEFAULT_LIST_REPOST_PREFERENCES: ListRepostPreferences = {
  showReposts: false,
  hideAds: true,
  hiddenRepostDisplayMode: 'hidden',
  allowedReposters: new Set(),
};

export interface ListRepostPreferenceRepository {
  getPreferences(): Promise<ListRepostPreferences>;
  setShowReposts(showReposts: boolean): Promise<void>;
  setHideAds(hideAds: boolean): Promise<void>;
  setHiddenRepostDisplayMode(mode: HiddenRepostDisplayMode): Promise<void>;
  setReposterAllowed(handle: string, allowed: boolean): Promise<void>;
  subscribe(listener: ListRepostPreferenceListener): () => void;
}

function applyChange(preferences: ListRepostPreferences, change: ListRepostPreferenceChange): ListRepostPreferences {
  const { reposterChanges, ...fields } = change;
  if (!reposterChanges) return { ...preferences, ...fields };
  const allowedReposters = new Set(preferences.allowedReposters);
  for (const [handle, allowed] of reposterChanges) {
    if (allowed) allowedReposters.add(handle);
    else allowedReposters.delete(handle);
  }
  return { ...preferences, ...fields, allowedReposters };
}

// A storage event can arrive while the initial snapshot is in flight.
export function watchRepostPreferences(
  repository: ListRepostPreferenceRepository,
  update: (preferences: ListRepostPreferences, loaded: boolean) => void,
  onLoadError?: () => void,
): () => void {
  let active = true;
  let loaded = false;
  let preferences = DEFAULT_LIST_REPOST_PREFERENCES;
  let pending: ListRepostPreferenceChange[] | null = [];
  const unsubscribe = repository.subscribe(change => {
    pending?.push(change);
    preferences = applyChange(preferences, change);
    update(preferences, loaded);
  });
  void repository.getPreferences().then(stored => {
    if (!active) return;
    preferences = (pending ?? []).reduce(applyChange, stored);
    pending = null;
    loaded = true;
    update(preferences, true);
  }, () => {
    pending = null;
    if (active) onLoadError?.();
  });
  return () => {
    active = false;
    unsubscribe();
  };
}
