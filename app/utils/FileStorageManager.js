// Offline-first storage for one bookmark instance.
//
// The browser keeps its own copy of the data in localStorage, so the app keeps
// working when the server can't be reached. Every change is saved locally
// first and then pushed to the server. While offline the change stays queued
// (the "dirty" flag) and is pushed as soon as the server answers again.
//
// The server numbers every saved version ("rev"). A push says which rev it was
// based on; if the server has moved on (another device saved meanwhile) it
// answers 409 with its current version and the two are merged (SyncMerge.js).
import { mergeDocs, ensureIds } from './SyncMerge.js';

const REQUEST_TIMEOUT_MS = 5000;
const RETRY_INTERVAL_MS = 30000;

const clone = obj => (obj == null ? obj : JSON.parse(JSON.stringify(obj)));

export class FileStorageManager {
    // Persisted per instance: { doc, base, baseRev, dirty }
    //   doc     - current data in this browser (what the UI shows)
    //   base    - the server version doc was last synced with
    //   baseRev - the server's rev number of base
    //   dirty   - doc has changes the server doesn't have yet
    static state = null;
    static online = navigator.onLine;
    static syncing = false;
    static syncQueued = false;
    static started = false;
    static statusListeners = [];
    static remoteListeners = [];
    static canApplyRemote = () => true;

    static get API_ENDPOINT() {
        const basePath = window.ASTERISK_BASE_PATH || '';
        return `${basePath}/api/bookmarks`;
    }

    static get STORAGE_KEY() {
        return `asterisk:${window.ASTERISK_BASE_PATH || '/'}:sync`;
    }

    // ---- listeners -------------------------------------------------------

    // cb({ online, syncing, dirty, hasData }) - for the status indicator
    static onStatus(cb) {
        this.statusListeners.push(cb);
        cb(this.getStatus());
    }

    // cb(doc) - the data changed from outside (other device / merge result)
    static onRemoteChange(cb) {
        this.remoteListeners.push(cb);
    }

    // fn() -> false while the UI can't take new data (e.g. a modal is open)
    static setCanApplyRemote(fn) {
        this.canApplyRemote = fn;
    }

    static getStatus() {
        return {
            online: this.online,
            syncing: this.syncing,
            dirty: !!this.state?.dirty,
            hasData: !!this.state?.doc
        };
    }

    static emitStatus() {
        const status = this.getStatus();
        this.statusListeners.forEach(cb => cb(status));
    }

    static emitRemote(doc) {
        this.remoteListeners.forEach(cb => cb(clone(doc)));
    }

    // ---- local persistence ----------------------------------------------

    static readState() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (error) {
            console.error('Could not read local bookmark copy:', error);
            return null;
        }
    }

    static writeState() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.state));
        } catch (error) {
            console.error('Could not write local bookmark copy:', error);
        }
    }

    // ---- network ----------------------------------------------------------

    static async request(url, options = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const response = await fetch(url, { ...options, cache: 'no-store', signal: controller.signal });
            this.setOnline(true);
            return response;
        } catch (error) {
            this.setOnline(false);
            throw error;
        } finally {
            clearTimeout(timer);
        }
    }

    static setOnline(online) {
        if (this.online !== online) {
            this.online = online;
            this.emitStatus();
        }
    }

    static async fetchRemote() {
        const response = await this.request(this.API_ENDPOINT + '?action=load');
        if (!response.ok) throw new Error(`Load failed: HTTP ${response.status}`);
        const data = await response.json();
        const rev = Number(response.headers.get('X-Asterisk-Rev') || 0);
        return { rev, data };
    }

    // ---- public API used by BookmarkManager ------------------------------

    static async loadData() {
        this.state = this.readState();
        this.startBackgroundSync();

        try {
            const remote = await this.fetchRemote();
            if (this.state?.dirty) {
                // Offline changes from last time: merge them into the server copy.
                const merged = mergeDocs(this.state.base, this.state.doc, remote.data);
                this.state = { doc: merged, base: remote.data, baseRev: remote.rev, dirty: true };
                this.writeState();
                this.sync();
            } else {
                this.state = { doc: remote.data, base: remote.data, baseRev: remote.rev, dirty: false };
                this.writeState();
            }
        } catch (error) {
            console.warn('Server not reachable, using the copy stored in this browser:', error.message);
        }

        this.emitStatus();
        return clone(this.state?.doc) || null;
    }

    // Saves locally right away, then pushes to the server in the background.
    // Always resolves true: the change is safe in this browser either way.
    static async saveData(data) {
        ensureIds(data); // ids go into the live data too, so later edits keep them
        this.state = {
            base: this.state?.base ?? null,
            baseRev: this.state?.baseRev ?? null,
            doc: clone(data),
            dirty: true
        };
        this.writeState();
        this.emitStatus();
        this.sync();
        return true;
    }

    // ---- sync -------------------------------------------------------------

    static startBackgroundSync() {
        if (this.started) return;
        this.started = true;
        window.addEventListener('online', () => this.refresh());
        window.addEventListener('offline', () => this.setOnline(false));
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') this.refresh();
        });
        setInterval(() => this.refresh(), RETRY_INTERVAL_MS);
        // Another tab of the same instance saved: pick up its copy.
        window.addEventListener('storage', event => {
            if (event.key !== this.STORAGE_KEY || !event.newValue) return;
            const theirs = JSON.parse(event.newValue);
            if (!this.state?.dirty && this.canApplyRemote()) {
                this.state = theirs;
                this.emitRemote(theirs.doc);
                this.emitStatus();
            }
        });
    }

    // Push queued changes, or pull the server's version if we have none.
    static async refresh() {
        if (this.state?.dirty) {
            return this.sync();
        }
        if (this.syncing || !this.canApplyRemote()) return;
        try {
            const remote = await this.fetchRemote();
            if (this.state?.dirty) return this.sync(); // edited while we were fetching
            if (remote.rev !== this.state?.baseRev) {
                this.state = { doc: remote.data, base: remote.data, baseRev: remote.rev, dirty: false };
                this.writeState();
                this.emitRemote(remote.data);
            }
        } catch {
            // offline - nothing to do, status already updated
        }
        this.emitStatus();
    }

    static async sync() {
        if (!this.state?.dirty) return;
        if (this.syncing) {
            this.syncQueued = true;
            return;
        }
        this.syncing = true;
        this.emitStatus();

        try {
            for (let attempt = 0; attempt < 5 && this.state.dirty; attempt++) {
                const sent = this.state.doc;
                const response = await this.request(this.API_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'save', baseRev: this.state.baseRev, data: sent })
                });

                if (response.ok) {
                    const { rev } = await response.json();
                    this.state.base = sent;
                    this.state.baseRev = rev;
                    // Still dirty if the user changed something while this was in flight.
                    if (this.state.doc === sent) this.state.dirty = false;
                    this.writeState();
                } else if (response.status === 409) {
                    // Server changed since our base: merge and try again.
                    if (!this.canApplyRemote()) break; // retry later, when the UI is idle
                    const remote = await response.json();
                    const merged = mergeDocs(this.state.base, this.state.doc, remote.data);
                    this.state = { doc: merged, base: remote.data, baseRev: remote.rev, dirty: true };
                    this.writeState();
                    this.emitRemote(merged);
                } else {
                    throw new Error(`Save failed: HTTP ${response.status}`);
                }
            }
        } catch (error) {
            console.warn('Sync postponed, changes stay in this browser:', error.message);
        } finally {
            this.syncing = false;
            this.emitStatus();
            if (this.syncQueued) {
                this.syncQueued = false;
                this.sync();
            }
        }
    }
}
