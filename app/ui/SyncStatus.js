// Small badge in the bottom-right corner showing the sync state:
// hidden when everything is synced, otherwise "Offline", "Syncing…" or
// "Not synced yet" with a hint that changes are kept in this browser.
import { FileStorageManager } from '../utils/FileStorageManager.js';

export class SyncStatus {
    static init() {
        const el = document.createElement('div');
        el.id = 'syncStatus';
        el.className = 'sync-status';
        el.setAttribute('role', 'status');
        document.body.appendChild(el);

        let hideTimer = null;
        let wasPending = false;

        FileStorageManager.onStatus(({ online, syncing, dirty, hasData }) => {
            clearTimeout(hideTimer);
            let text = '';
            let state = '';

            if (!online) {
                state = 'offline';
                text = dirty
                    ? 'Offline · changes saved in this browser, will sync later'
                    : hasData ? 'Offline · showing the copy saved in this browser'
                              : 'Offline · no copy saved in this browser yet';
            } else if (syncing) {
                state = 'syncing';
                text = 'Syncing…';
            } else if (dirty) {
                state = 'pending';
                text = 'Changes not synced yet · will retry';
            } else if (wasPending) {
                state = 'synced';
                text = 'All changes synced';
                hideTimer = setTimeout(() => el.classList.remove('visible'), 2500);
            }

            wasPending = !online || syncing || dirty;
            el.dataset.state = state;
            el.textContent = text;
            el.classList.toggle('visible', text !== '');
        });
    }
}
