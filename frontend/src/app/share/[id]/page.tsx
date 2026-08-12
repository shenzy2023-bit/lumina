'use client'

import React, { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { getSharedSessionAPI } from '@/api/os'
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer'

export default function SharedSessionPage() {
  const params = useParams()
  const publicId = params.id as string
  const [session, setSession] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!publicId) return
    getSharedSessionAPI(publicId)
      .then(data => {
        setSession(data as Record<string, unknown>)
        setLoading(false)
      })
      .catch(err => {
        console.error(err)
        setError('Oturum bulunamadı veya erişim yetkiniz yok.')
        setLoading(false)
      })
  }, [publicId])

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background text-white">Yükleniyor...</div>
  }

  if (error || !session) {
    return <div className="min-h-screen flex items-center justify-center bg-background text-red-400">{error}</div>
  }

  return (
    <div className="min-h-screen bg-background text-white p-4 md:p-8 flex justify-center">
      <div className="w-full max-w-4xl flex flex-col gap-8">
        <div className="flex flex-col gap-2 pb-4 border-b border-primary/20">
          <h1 className="text-2xl font-bold">{String(session.session_name || 'Lumina Sohbeti')}</h1>
          <p className="text-sm text-muted-foreground">Oluşturulma: {new Date(Number(session.created_at || 0) * 1000).toLocaleString()}</p>
        </div>
        
        <div className="flex flex-col gap-6">
          {Array.isArray(session.runs) && session.runs.map((run: Record<string, unknown>, idx: number) => (
            <div key={idx} className="flex flex-col gap-6">
              {/* User Message */}
              <div className="flex w-full">
                <div className="flex flex-col w-full max-w-3xl ml-auto rounded-3xl bg-primary/20 px-5 py-4">
                  <div className="flex items-center gap-2 mb-2 opacity-70">
                    <span className="text-xs font-semibold">Kullanıcı</span>
                  </div>
                  <div>
                    {typeof run.run_input === 'string' ? run.run_input : JSON.stringify(run.run_input)}
                  </div>
                </div>
              </div>
              
              {/* AI Message */}
              <div className="flex w-full">
                <div className="flex flex-col w-full max-w-3xl mr-auto p-4 rounded-xl">
                  <div className="flex items-center gap-2 mb-2 text-primary">
                    <span className="text-xs font-semibold uppercase">{String(session.agent_id || 'Yapay Zeka')}</span>
                  </div>
                  <div>
                    <MarkdownRenderer>{String(run.content || '')}</MarkdownRenderer>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        
        <div className="pt-8 pb-4 text-center text-xs text-muted-foreground border-t border-primary/20">
          Lumina Cloud ile oluşturulmuştur.
        </div>
      </div>
    </div>
  )
}
