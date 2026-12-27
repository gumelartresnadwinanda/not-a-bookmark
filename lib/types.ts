export type ThemePreference = 'system' | 'light' | 'dark';

export type UiMode = 'simple' | 'complex';

export type LinkHealthStatus = 'unchecked' | 'ok' | 'redirect' | 'broken' | 'unreachable';

export type ViewMode = 'compact' | 'list' | 'cards';

export type SortField = 'title' | 'url' | 'tags' | 'createdAt' | 'updatedAt';
export type SortDirection = 'asc' | 'desc';

export type SmartView =
  | 'all'
  | 'unsorted'
  | 'temp'
  | 'duplicates'
  | 'broken'
  | 'archive'
  | 'trash';

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface LinkItem {
  id: string;
  url: string;
  canonicalUrl: string;
  domain: string;
  title: string;
  description: string;
  note: string;
  faviconUrl: string;
  imageUrl: string;
  folderId: string | null; // null = Unsorted
  tags: string[];
  expiresAt: number | null; // timestamp for Temp links (7d / 30d), null = Keep Forever
  archivedAt: number | null;
  deletedAt: number | null;
  linkStatus: LinkHealthStatus;
  statusCode: number | null;
  lastCheckedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PageMetadata {
  url: string;
  title: string;
  description: string;
  imageUrl: string;
  faviconUrl: string;
}

export interface SaveLinkInput {
  url: string;
  title?: string;
  description?: string;
  note?: string;
  faviconUrl?: string;
  imageUrl?: string;
  folderId?: string | null;
  tags?: string[];
  expiresAt?: number | null;
  allowDuplicate?: boolean;
}

export interface SaveLinkResult {
  link: LinkItem;
  alreadyExisted: boolean;
  wasRestoredFromArchiveOrTrash: boolean;
}

export interface UserPreferences {
  theme: ThemePreference;
  uiMode: UiMode;
  viewMode: ViewMode;
  sortField: SortField;
  sortDirection: SortDirection;
  sidebarCollapsed: boolean;
}

export interface VaultSnapshot {
  links: LinkItem[];
  folders: Folder[];
}

export interface BrokenScanProgress {
  running: boolean;
  total: number;
  checked: number;
  brokenCount: number;
  startedAt: number | null;
  completedAt: number | null;
}

export interface NativeBookmarkPreview {
  totalBookmarks: number;
  totalFolders: number;
  alreadySavedCount: number;
  newCount: number;
  rootNames: string[];
}

export interface BackupPayload {
  version: 1;
  app: 'not-a-bookmark';
  exportedAt: string;
  folders: Folder[];
  links: LinkItem[];
}
