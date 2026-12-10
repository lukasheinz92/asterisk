// Three-way merge of bookmark documents, used when this browser has offline
// changes and the server copy changed in the meantime (e.g. edited on another
// device). Every tab, group and bookmark carries a stable `id`, so items are
// matched by id rather than by position or name.
//
//   base   - the server version this browser last synced with
//   local  - this browser's current version (includes offline edits)
//   remote - the server's current version
//
// Rules: a field changed on only one side takes that side's value; a field
// changed on both sides takes the local value. Items added on either side are
// kept. A deletion wins unless the other side edited the item meanwhile.

const CHILD_KEY = { tab: 'groups', group: 'bookmarks', bookmark: null };
const CHILD_KIND = { tab: 'group', group: 'bookmark' };

export function newId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Gives every tab, group and bookmark an id if it doesn't have one yet.
// Mutates in place; returns true if anything was added.
export function ensureIds(doc) {
    let changed = false;
    for (const tab of doc?.tabs || []) {
        if (!tab.id) { tab.id = newId(); changed = true; }
        for (const group of tab.groups || []) {
            if (!group.id) { group.id = newId(); changed = true; }
            for (const bookmark of group.bookmarks || []) {
                if (!bookmark.id) { bookmark.id = newId(); changed = true; }
            }
        }
    }
    return changed;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeItem(base, local, remote, kind) {
    const childKey = CHILD_KEY[kind];
    const result = {};
    const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
        if (key === childKey) continue;
        const b = base ? base[key] : undefined;
        const value = same(local[key], b) ? remote[key] : local[key];
        if (value !== undefined) result[key] = value;
    }
    if (childKey) {
        result[childKey] = mergeList(
            base ? base[childKey] : [],
            local[childKey] || [],
            remote[childKey] || [],
            CHILD_KIND[kind]
        );
    }
    return result;
}

function mergeList(base = [], local = [], remote = [], kind) {
    const byId = list => new Map(list.map(item => [item.id, item]));
    const b = byId(base), l = byId(local), r = byId(remote);

    // Order: if this browser reordered the list, its order wins; otherwise the
    // server's. Items only present in the other list are appended.
    const localReordered = !same(base.map(i => i.id), local.map(i => i.id));
    const primary = localReordered ? local : remote;
    const secondary = localReordered ? remote : local;
    const order = [...primary.map(i => i.id)];
    for (const item of secondary) if (!order.includes(item.id)) order.push(item.id);

    const result = [];
    for (const id of order) {
        const inB = b.has(id), inL = l.has(id), inR = r.has(id);
        if (inL && inR) {
            result.push(mergeItem(b.get(id), l.get(id), r.get(id), kind));
        } else if (inL) {
            // Not on the server: added here, or deleted there.
            if (!inB || !same(b.get(id), l.get(id))) result.push(l.get(id));
        } else if (inR) {
            // Not here: added on the server, or deleted here.
            if (!inB || !same(b.get(id), r.get(id))) result.push(r.get(id));
        }
    }
    return result;
}

function mergeMap(base = {}, local = {}, remote = {}) {
    const result = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) {
        const value = same(local[key], base[key]) ? remote[key] : local[key];
        if (value !== undefined) result[key] = value;
    }
    return result;
}

export function mergeDocs(base, local, remote) {
    base = base || { tabSortOrder: {}, tabs: [] };
    return {
        tabSortOrder: mergeMap(base.tabSortOrder || {}, local.tabSortOrder || {}, remote.tabSortOrder || {}),
        tabs: mergeList(base.tabs || [], local.tabs || [], remote.tabs || [], 'tab')
    };
}
