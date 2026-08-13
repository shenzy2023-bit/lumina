import type { Metadata, Viewport } from 'next'
import { DM_Mono, Geist } from 'next/font/google'
import { NuqsAdapter } from 'nuqs/adapters/next/app'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/hooks/useAuth'
import './globals.css'
import '@livekit/components-styles'
const geistSans = Geist({
  variable: '--font-geist-sans',
  weight: '400',
  subsets: ['latin']
})

const dmMono = DM_Mono({
  subsets: ['latin'],
  variable: '--font-dm-mono',
  weight: '400'
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover'
}

export const metadata: Metadata = {
  title: 'Lumina Cloud',
  description:
    'Lumina Cloud ile modellerinizi, sohbetlerinizi ve AI çalışma alanınızı tek yerde yönetin.'
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="tr">
      <body className={`${geistSans.variable} ${dmMono.variable} antialiased`}>
        <AuthProvider>
          <NuqsAdapter>{children}</NuqsAdapter>
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  )
}
