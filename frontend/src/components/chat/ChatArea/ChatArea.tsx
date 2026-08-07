'use client'

import ChatInput from './ChatInput'
import MessageArea from './MessageArea'
import { SelectionMenu } from './SelectionMenu'
import { Menu } from 'lucide-react'
import { useStore } from '@/store'

const ChatArea = () => {
  const { setIsMobileSidebarOpen } = useStore()

  return (
    <main className="relative m-0 md:m-1.5 flex flex-grow flex-col rounded-none md:rounded-xl bg-background w-full">
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 border-b border-primary/10">
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-1.5 rounded-md hover:bg-accent text-primary"
          >
            <Menu size={20} />
          </button>
          <span className="font-dmmono text-sm font-bold uppercase text-white">Lumina UI</span>
        </div>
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
