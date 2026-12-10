# Asterisk - Bookmark Manager

A comprehensive bookmark manager that organizes your bookmarks into tabs and groups for easy access and management. Supports multiple instances for separating different bookmark collections.

## Description

Asterisk is a web-based bookmark manager that helps you organize your bookmarks using a hierarchical structure:
- **Instances**: Separate bookmark collections (e.g., personal, work)
- **Tabs**: Top-level containers for organizing bookmarks by category
- **Groups**: Sub-containers within tabs for further organization
- **Bookmarks**: Individual links with titles and optional icons

## Features

- **Multi-Instance Support**: Run multiple separate bookmark collections from a single installation
- **Tab Management**: Add, modify, and delete tabs to organize your bookmarks
- **Group Management**: Create groups within tabs for better categorization
- **Bookmark Management**: Add, modify, and delete individual bookmarks
- **Drag-and-Drop Reordering**:
  - Reorder tabs with three sections: Top, Default (alphabetical), and Bottom
  - Reorder bookmarks within tabs for custom organization
- **Icon Support**: Custom icons for bookmarks stored locally (shared across instances)
- **Local Data Storage**: All data saved locally in the `data` folder
- **GUI Configuration**: Global and per-instance settings (sidebar width, search bar visibility, more later)
- **Offline Mode**: Works without a connection to the server; changes made offline sync automatically once the server is reachable again

## Offline Mode and Sync

When served over `https://` (or `localhost`), Asterisk keeps working when the server can't be reached, e.g. on a laptop on a train:

- **App**: a service worker (`sw.js`) stores the page, code, styles and all icons in the browser. Each instance is stored the first time it is opened while online.
- **Data**: every instance keeps its own copy of the bookmarks in the browser (`localStorage`). Changes are saved there first and then pushed to the server; while offline they wait in the browser and are pushed as soon as the server answers again (on reconnect, when the tab becomes visible, and every 30 s).
- **Conflicts**: the server numbers each saved version (`data/revisions.json`). If another device saved in the meantime, the browser merges both versions (`app/utils/SyncMerge.js`): every tab, group and bookmark has a stable `id`, edits to different items or fields are combined, additions on either side are kept, and a deletion wins unless the other side edited the item. Same field changed on both sides: this browser's value wins.
- **Status**: a badge in the bottom-right corner shows *Offline*, *Syncing…* or *Not synced yet*; it is hidden when everything is synced.

Existing bookmark files get `id`s added automatically on the first server start.

## Installation (Docker)

Asterisk runs as a Docker container (a zero-dependency Node.js server):

```bash
docker compose up -d --build
```

- **Data**: mounted at `/data` in the container (`DATA_DIR`); `compose.yaml` uses `/mnt/dietpi_userdata/appdata/asterisk/data` on the host. The folder must be writable by UID 1000 (the container's `node` user). Missing files are created on first start.
- **Network**: `compose.yaml` publishes no port; it joins the `nginx-proxy-manager_default` network, and a reverse proxy forwards `https://<your host>/` to `http://asterisk:8666`. HTTPS is required for the offline mode. Don't enable proxy-side asset caching, or browsers get stale code after an update.
- **Port**: `PORT` (default `8666`).
- **Health check**: `GET /api/health` (also used by the image's `HEALTHCHECK`).
- **No login**: the app has no authentication. If it is reachable from the internet, protect it at the proxy (e.g. an access list with a password).

### Managing instances

Instances are listed in `data/instances.json`:

```json
{ "instances": ["personal", "work"] }
```

Edit the file and restart the container (`docker compose restart`): instances are read at startup. Removing an instance from the list keeps its `bookmarks-{instance}.json`; delete that file by hand if it is no longer needed. Without `instances.json`, a single `default` instance is created.

### Local development

```bash
node simple-server.js                          # http://localhost:8666/, data in ./data
PORT=8777 DATA_DIR=/tmp/asterisk-data node simple-server.js
```

`localhost` counts as a secure origin, so the offline mode works there too.

## Data Storage

```
data/
├── instances.json           # Configuration: list of instance names
├── config.json               # GUI settings: "global" section + one optional section per instance
├── bookmarks-personal.json  # Bookmark data for "personal" instance
├── bookmarks-work.json      # Bookmark data for "work" instance
├── revisions.json           # Version number per instance (for offline sync)
└── icons/                   # Shared icons for all instances
```

- **Instances Config**: `data/instances.json` contains the list of available instances
- **Bookmark Data**: Each instance has its own `bookmarks-{instance}.json` file
- **Icons**: Stored in `data/icons/` subfolder, shared across all instances
- **Manual Icon Downloads**: Icons (`.png`) must be downloaded manually from sources like [Dashboard Icons](https://dashboardicons.com/icons)

## GUI Configuration

Stored in `data/config.json`. It has a `"global"` section applied to every instance, plus one optional section per instance name — any key set there overrides the same key under `"global"` for that instance only; keys not set anywhere fall back to the built-in defaults. Auto-created with just a `"global"` section (all defaults) on first server start.

Current settings:

| Key             | Type    | Default | Effect                          | Adjustable in GUI? |
|-----------------|---------|---------|----------------------------------|---------------------|
| `sidebarWidth`  | number  | `240`   | Width in pixels of the left tab panel | Yes — drag the thin handle on the sidebar's right edge |
| `searchEnabled` | boolean | `true`  | Shows/hides the tab search box    | Yes — Settings (gear icon, top right) |

Dragging the sidebar handle saves the new width as an override for **that instance only** (via `POST /api/config`), leaving `global` and other instances untouched — the same precedence rule as hand-editing. The Settings dialog saves `searchEnabled` the same way.

Example — every instance gets a 240px sidebar, except `work` which gets 400px with search disabled:

```json
{
  "global": { "sidebarWidth": 240, "searchEnabled": true },
  "work":   { "sidebarWidth": 400, "searchEnabled": false }
}
```

Note: `global` is a reserved instance name (it can't be used for a real instance, since it's this section key).

Changes take effect on browser reload — no server restart needed.

## URL Structure

- `/` - Landing page listing all instances
- `/personal/` - Personal bookmarks instance
- `/work/` - Work bookmarks instance
- `/api/health` - Health check
- `/sw.js`, `/api/assets` - Service worker and the list of files it stores for offline use

## Technical Details

- **Server Port**: 8666 (`PORT`)
- **Data Format**: JSON files in the data folder (`DATA_DIR`)
- **Platform**: Docker (`node:22-alpine`); any machine with Node.js for development
- **Web Interface**: Accessible via any modern web browser
- **Reserved Instance Names**: `api`, `data`, `app`, `styles`, `images`, `icons`, `global` (cannot be used)

## Limitations

Current limitations that may be improved in future versions:

- **Manual Icon Management**: Icons must be downloaded manually and placed in the correct folder
- **Limited Search Functionality**: When enabled, search only works for tabs, not for individual bookmarks
- **Instances Edited by Hand**: Adding or removing an instance means editing `data/instances.json` and restarting the container
- **Theme Options**: Only dark theme is available

## Getting Started

1. Start the container (see Installation) and list your instances in `data/instances.json`
2. Open your browser at the app's address
3. Select an instance from the list (open each instance once while online to make it available offline)
4. Start adding tabs, groups, and bookmarks
5. Download icons from [Dashboard Icons](https://dashboardicons.com/icons) and place them in `data/icons/`
6. Organize your bookmarks using drag-and-drop functionality
