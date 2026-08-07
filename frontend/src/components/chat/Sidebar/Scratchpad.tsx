import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStore } from '@/store'
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer'
import { Pin, X, Trash } from 'lucide-react'

interface ScratchpadProps {
  isOpen: boolean
  onClose: () => void
}

export default function Scratchpad({ isOpen, onClose }: ScratchpadProps) {
  const { pinnedItems, setPinnedItems } = useStore()

  const removePin = (id: string) => {
    setPinnedItems(pinnedItems.filter(item => item.id !== id))
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 320, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="h-full bg-background border-r border-primary/10 overflow-hidden flex flex-col shrink-0"
        >
          <div className="flex items-center justify-between p-4 border-b border-primary/10 shrink-0">
            <div className="flex items-center gap-2 text-primary font-medium uppercase text-sm">
              <Pin size={16} />
              Not Defteri
            </div>
            <button
              onClick={onClose}
              className="text-muted-foreground hover:text-primary transition-colors p-1"
            >
              <X size={14} />
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4 font-geist">
            {pinnedItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-center gap-2 opacity-50 pt-10">
                <Pin size={32} />
                <p className="text-xs">Henüz sabitlenmiş bir mesajınız yok.</p>
              </div>
            ) : (
              pinnedItems.map((item) => (
                <div key={item.id} className="group relative bg-accent/30 border border-primary/10 rounded-xl p-3 text-sm">
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => removePin(item.id)}
                      className="text-muted-foreground hover:text-destructive bg-background p-1 rounded-md shadow-sm border border-primary/10"
                      title="Kaldır"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                  <div className="prose-p:my-1 prose-pre:my-2 overflow-x-auto max-h-[300px] overflow-y-auto">
                    <MarkdownRenderer>{item.content}</MarkdownRenderer>
                  </div>
                </div>
              ))
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
