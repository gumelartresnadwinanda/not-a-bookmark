# Not a Bookmark

A private link vault, keyboard-first Command Palette, Side Panel, and Full-Page Manager for Chrome and Firefox. Everything is stored locally in IndexedDB (Dexie), completely isolated from native browser bookmarks so saved pages never appear in your address bar autocomplete.

## Features

- **Simple Mode (Default) & Complex Mode Toggle**:
  - **Simple Mode (default)** behaves like a clean classic bookmark manager: compact rows showing **only the site logo (favicon) and title** plus expandable folders across the Popup, Side Panel, `Alt+K` Palette, and Dashboard.
  - **Complex Mode** (1-click toggle synced across all surfaces) unlocks the full power-user Manager: Tags, Notes, Temp (`7d` / `30d`) auto-archiving, Cards view, Bulk Move/Tag/Archive/Trash, Duplicate Merger, Broken Link Scanner, Archive, and Trash.
- **Zero Address-Bar Leakage**: Saved links never touch Chrome or Firefox's native bookmark database.
- **Instant Quick-Save Popover (`Alt+S` or toolbar click)**: Auto-saves the active tab to `Unsorted` with scraped title, favicon, description, and OG preview image while letting you assign a nested folder, add tags, write a note, or set a Temp retention timer (`7d` / `30d`). Smart URL normalization detects already-saved pages even when tracking parameters (`utm_*`, `fbclid`, `gclid`) or `#hash` fragments differ.
- **In-Page Command Palette (`Alt+K`)**: Centered Shadow DOM overlay on web pages with automatic fallback to the Dashboard palette on restricted browser pages (`chrome://`, `about:`). Supports fuzzy search across title, URL, folder, `#tags`, notes, and `>` quick commands.
- **Side Panel (Chrome) & Sidebar (Firefox) (`Alt+Shift+B`)**: Compact docked view beside your active tab.
- **Full-Page Dashboard**:
  - Nested folder tree with expand/collapse, inline create/rename/delete, and HTML5 drag-and-drop for links and folders.
  - Compact List and Visual Preview Card view modes.
  - Sorting (asc/desc) by Title, URL, Tags, Date Added, and Recently Updated.
  - Multi-select bulk actions (Move Folder, Batch Add/Remove Tags, Archive, Restore, Trash).
  - **Import & Evict**: Migrate existing Chrome/Firefox bookmarks into your private vault with an optional confirmed cleanup of native bookmarks.
  - **Duplicate Cleanup**: Group canonical URL matches and merge tags/notes into one primary link.
  - **Broken Link Scanner**: On-demand background check flagging 404/unreachable pages.
  - **Auto-Expiring Temp Links**: Background alarm moves expired `7d`/`30d` links into Archive without deleting them.
  - **Portable Backup**: Lossless JSON export/import (Merge or Replace) + standard Netscape Bookmarks HTML export/import.
  - **System Light / Dark Theme** with manual override synced across all surfaces.

## Development & Building

```bash
pnpm install

# Development
pnpm dev              # Chrome MV3
pnpm dev:firefox      # Firefox MV3

# Production builds
pnpm build            # Outputs .output/chrome-mv3
pnpm build:firefox    # Outputs .output/firefox-mv3

# Tests & type checking
pnpm typecheck
pnpm test
```

## Loading Unpacked

### Chrome / Edge / Brave
1. Run `pnpm build`.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select `.output/chrome-mv3`.

### Firefox
1. Run `pnpm build:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `.output/firefox-mv3/manifest.json`.
