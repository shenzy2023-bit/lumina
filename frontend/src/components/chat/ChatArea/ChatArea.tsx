'use client'

import ChatInput from './ChatInput'
import MessageArea from './MessageArea'
import { SelectionMenu } from './SelectionMenu'
import { Menu, Mic, Share2 } from 'lucide-react'
import { useStore } from '@/store'
import { shareSessionAPI } from '@/api/os'
import { toast } from 'sonner'
import React from 'react'
import { Button } from '@/components/ui/button'

import VoiceRoom from './VoiceRoom'

const ChatArea = () => {
  const { setIsMobileSidebarOpen, selectedEndpoint, authToken } = useStore()
  const [isSharing, setIsSharing] = React.useState(false)

  const [isVoiceRoomOpen, setIsVoiceRoomOpen] = React.useState(false)

  const handleShare = async () => {
    if (!selectedEndpoint) return
    try {
      setIsSharing(true)
      const res = await shareSessionAPI(selectedEndpoint, authToken)
      const url = `${window.location.origin}${res.share_url}`
      await navigator.clipboard.writeText(url)
      toast.success('Konuşma paylaşıldı! Bağlantı panoya kopyalandı.')
    } catch (err) {
      toast.error('Paylaşım başarısız oldu.')
      console.error(err)
    } finally {
      setIsSharing(false)
    }
  }

  return (
    <main className="relative m-0 flex min-w-0 flex-grow flex-col overflow-hidden bg-background/70 md:m-1.5 md:rounded-2xl md:border md:border-white/[0.08] md:bg-background/80 md:shadow-xl md:shadow-black/10">
      {/* Header */}
      <div className="safe-area-top flex min-h-16 items-center justify-between gap-3 border-b border-white/[0.08] bg-background/70 px-3 py-2 backdrop-blur-xl sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="touch-target flex items-center justify-center rounded-xl text-secondary transition-colors hover:bg-white/[0.08] hover:text-white md:hidden"
            aria-label="Ana menüyü aç"
          >
            <Menu size={20} />
          </button>
          <div className="min-w-0">
            <span className="block truncate font-dmmono text-xs font-semibold uppercase tracking-[0.16em] text-white sm:text-sm">
              Lumina Cloud
            </span>
            <span className="hidden text-[11px] text-muted sm:block">
              Odaklanmış AI çalışma alanı
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsVoiceRoomOpen(true)}
            className="touch-target flex min-h-10 items-center gap-2 rounded-xl border-white/[0.12] bg-white/[0.025] px-3 text-xs text-secondary hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
          >
            <Mic className="h-4 w-4 text-brand" />
            Sesli Asistan
          </Button>

          {selectedEndpoint && (
            <Button
              variant="outline"
              size="sm"
              className="touch-target flex min-h-10 items-center gap-2 rounded-xl border-white/[0.12] bg-white/[0.025] px-3 text-xs text-secondary hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
              onClick={handleShare}
              disabled={isSharing}
            >
              <Share2 size={14} />
              {isSharing ? 'Paylaşılıyor...' : 'Paylaş'}
            </Button>
          )}
        </div>
      </div>

      <MessageArea />

      <div className="safe-area-bottom sticky bottom-0 z-20 w-full border-t border-white/[0.06] bg-background/80 px-2 pb-2 pt-2 backdrop-blur-xl md:px-4 md:pb-3">
        <SelectionMenu />
        <ChatInput />
      </div>

      {isVoiceRoomOpen && (
        <VoiceRoom onClose={() => setIsVoiceRoomOpen(false)} />
      )}
    </main>
  )
}

export default ChatArea
