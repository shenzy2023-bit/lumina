'use client'

import Sidebar from '@/components/chat/Sidebar/Sidebar'
import { ChatArea } from '@/components/chat/ChatArea'
import { Suspense, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useRouter } from 'next/navigation'
import { LoaderCircle, Sparkles } from 'lucide-react'

export default function Home() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login')
    }
  }, [user, loading, router])

  if (loading) {
    return (
      <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background px-6 text-white">
        <div
          className="lumina-grid pointer-events-none absolute inset-0 opacity-50"
          aria-hidden="true"
        />
        <div className="relative z-10 flex max-w-sm flex-col items-center text-center">
          <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-white shadow-xl shadow-brand/20">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <LoaderCircle
            className="mb-4 h-5 w-5 animate-spin text-brand"
            aria-label="Yükleniyor"
          />
          <p className="text-lg font-semibold tracking-tight">
            Çalışma alanınız hazırlanıyor
          </p>
          <p className="mt-2 text-sm leading-6 text-secondary">
            Güvenli bağlantı kuruluyor, lütfen birkaç saniye bekleyin.
          </p>
          <button
            type="button"
            onClick={() => router.push('/login')}
            className="mt-6 text-xs font-medium text-muted underline decoration-brand/50 underline-offset-4 transition-colors hover:text-brand"
          >
            Giriş ekranına dön
          </button>
        </div>
      </main>
    )
  }

  if (!user) {
    return null
  }

  return (
    <Suspense
      fallback={
        <main className="flex min-h-[100dvh] items-center justify-center bg-background text-sm text-secondary">
          Yükleniyor...
        </main>
      }
    >
      <div className="flex h-[100dvh] w-full overflow-hidden bg-background/80">
        <Sidebar />
        <ChatArea />
      </div>
    </Suspense>
  )
}
