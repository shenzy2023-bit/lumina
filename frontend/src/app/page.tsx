'use client'
import Sidebar from '@/components/chat/Sidebar/Sidebar'
import { ChatArea } from '@/components/chat/ChatArea'
import WorkspaceHub from '@/components/workspace/WorkspaceHub'
import CommandPalette from '@/components/chat/CommandPalette/CommandPalette'
import { Suspense, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useRouter } from 'next/navigation'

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
      <div className="flex h-screen flex-col items-center justify-center bg-gray-950 text-white">
        <p className="mb-4 text-xl font-semibold">Yükleniyor...</p>
        <p className="mb-6 text-sm text-gray-500">
          Sunucuya bağlanılıyor, lütfen bekleyin.
        </p>
        <button
          onClick={() => router.push('/login')}
          className="rounded bg-blue-600 px-4 py-2 text-sm transition-colors hover:bg-blue-700"
        >
          Eğer takılı kaldıysa buraya tıklayarak giriş yapabilirsiniz
        </button>
      </div>
    )
  }

  if (!user) {
    return null
  }

  return (
    <Suspense fallback={<div>Loading...</div>}>
      <div className="flex h-[100dvh] w-full overflow-hidden bg-background/80">
        <Sidebar />
        <ChatArea />
        <WorkspaceHub />
        <CommandPalette />
      </div>
    </Suspense>
  )
}
