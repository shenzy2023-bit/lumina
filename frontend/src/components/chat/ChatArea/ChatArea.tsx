'use client'

import ChatInput from './ChatInput'
import MessageArea from './MessageArea'
import { SelectionMenu } from './SelectionMenu'
import { Menu, Share2 } from 'lucide-react'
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
    <main className="relative m-0 md:m-1.5 flex flex-grow flex-col rounded-none md:rounded-xl bg-background w-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-primary/10">
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsMobileSidebarOpen(true)}
            className="md:hidden p-1.5 rounded-md hover:bg-accent text-primary"
          >
            <Menu size={20} />
          </button>
          <span className="md:hidden font-dmmono text-sm font-bold uppercase text-white">Lumina UI</span>
        </div>
        
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsVoiceRoomOpen(true)}
            className="flex items-center gap-2 text-xs text-muted-foreground hover:text-white border-primary/20 bg-primary/5 hover:bg-primary/10"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
            Sesli Asistan
          </Button>

          {selectedEndpoint && (
            <Button 
              variant="outline" 
              size="sm" 
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-white"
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
      
      <div className="sticky bottom-0 md:ml-9 px-2 md:px-4 pb-2 w-full">
        <SelectionMenu />
        <ChatInput />
      </div>

      {isVoiceRoomOpen && <VoiceRoom onClose={() => setIsVoiceRoomOpen(false)} />}
    </main>
  )
}

export default ChatArea
