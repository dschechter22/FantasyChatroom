// Served at /manifest.webmanifest. This is what lets a phone add the site to its
// home screen and open it like an app. No service worker on purpose: scores and
// bets should always come from the network, never from a stale offline copy.
export default function manifest() {
  return {
    name: 'Fantasy Chatroom',
    short_name: 'Chatroom',
    description: 'Fantasy football league history and stats',
    start_url: '/',
    display: 'standalone',
    background_color: '#faf6ec',
    theme_color: '#124d31',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
