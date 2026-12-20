/**
 * Register the app-shell service worker from the production build. Dev keeps
 * Vite's unbundled modules and HMR outside the cache.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      void import('@renderer/services/LoggerService')
        .then(({ loggerService }) => loggerService.withContext('PWA').warn('Service worker registration failed', error))
        .catch(() => undefined)
    })
  }

  if (document.readyState === 'complete') {
    register()
  } else {
    window.addEventListener('load', register, { once: true })
  }
}
