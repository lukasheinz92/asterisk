// Main application entry point
import BookmarkManager from './app/core/BookmarkManager.js';
import { GuiConfigManager } from './app/utils/GuiConfigManager.js';
import { SidebarResizer } from './app/ui/SidebarResizer.js';
import { SyncStatus } from './app/ui/SyncStatus.js';
import { registerServiceWorker } from './app/utils/OfflineCache.js';

// Default empty config - will be overridden by file data
const defaultConfig = {
    tabSortOrder: {},
    tabs: []
};

async function initializeApp() {
    SyncStatus.init();
    await GuiConfigManager.loadAndApply();
    SidebarResizer.init();

    try {
        new BookmarkManager(defaultConfig);
    } catch (error) {
        console.error('Error creating BookmarkManager:', error);
    }

    // Makes the app itself (code, styles, icons) available offline
    registerServiceWorker();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp);
} else {
    initializeApp();
}
