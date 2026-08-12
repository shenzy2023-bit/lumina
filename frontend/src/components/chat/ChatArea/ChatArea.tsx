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

const ChatArea = () => {
  const { setIsMobileSidebarOpen, selectedEndpoint, authToken } = useStore()
  const [isSharing, setIsSharing] = React.useState(false)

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

      <MessageArea />
      
      <div className="sticky bottom-0 md:ml-9 px-2 md:px-4 pb-2 w-full">
        <SelectionMenu />
        <ChatInput />
      </div>
    </main>
  )
}

export default ChatArea
