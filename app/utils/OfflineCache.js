// Registers the service worker (/sw.js) and asks it to store everything this
// instance needs to start without a connection: its page, the code, styles,
// images and all icons. Service workers only run on https:// or localhost.
export async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) {
        console.warn('Offline mode unavailable: service workers need https:// (or localhost)');
        return;
    }
    try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        const registration = await navigator.serviceWorker.ready;
        const basePath = window.ASTERISK_BASE_PATH || '';
        registration.active?.postMessage({ type: 'precache', basePath });
        // Ask the browser not to evict the stored copy when space runs low
        navigator.storage?.persist?.();
    } catch (error) {
        console.error('Service worker registration failed:', error);
    }
}
