import type {
  BrokenScanProgress,
  Folder,
  LinkItem,
  PageMetadata,
  SaveLinkInput,
  SaveLinkResult,
  ThemePreference,
  UiMode,
} from './types';

export type ExtensionMessage =
  | { type: 'DB_CHANGED' }
  | { type: 'THEME_CHANGED'; theme: ThemePreference }
  | { type: 'UI_MODE_CHANGED'; uiMode: UiMode }
  | { type: 'TOGGLE_PALETTE' }
  | { type: 'SHOW_TOAST'; title: string; subtitle?: string; variant?: 'saved' | 'existing' | 'error' }
  | { type: 'EXTRACT_PAGE_META' }
  | { type: 'GET_PALETTE_DATA' }
  | { type: 'SAVE_LINK_FROM_CONTENT'; input: SaveLinkInput }
  | { type: 'OPEN_URL'; url: string; newTab: boolean }
  | { type: 'OPEN_DASHBOARD'; hash?: string }
  | { type: 'OPEN_SIDE_PANEL' }
  | { type: 'START_BROKEN_SCAN'; linkIds?: string[] }
  | { type: 'CANCEL_BROKEN_SCAN' }
  | { type: 'GET_BROKEN_SCAN_PROGRESS' };

export interface PaletteDataResponse {
  links: LinkItem[];
  folders: Folder[];
  theme: ThemePreference;
  uiMode: UiMode;
}

export type ExtractPageMetaResponse = PageMetadata;
export type SaveFromContentResponse = SaveLinkResult;
export type BrokenScanProgressResponse = BrokenScanProgress;
