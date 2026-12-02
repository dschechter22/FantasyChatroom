import { LayoutProvider } from '../hooks/LayoutContext'
import './globals.css'

export const metadata = {
  title: 'Fantasy Chatroom',
  description: 'Fantasy football league history and stats',
  // Home-screen app: icon and name on iPhone (Android reads app/manifest.js)
  appleWebApp: { capable: true, title: 'Chatroom', statusBarStyle: 'default' },
  icons: { icon: '/icons/favicon-32.png', apple: '/icons/apple-touch-icon.png' },
}

export const viewport = {
  themeColor: '#124d31',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <LayoutProvider>
          {children}
        </LayoutProvider>
      </body>
    </html>
  )
}
