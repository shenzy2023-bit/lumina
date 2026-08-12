'use client'
import { Button } from '@/components/ui/button'
import { EntitySelector } from '@/components/chat/Sidebar/EntitySelector'
import useChatActions from '@/hooks/useChatActions'
import { useStore } from '@/store'
import { motion, AnimatePresence } from 'framer-motion'
import { useState, useEffect } from 'react'
import Icon from '@/components/ui/icon'
import { getProviderIcon } from '@/lib/modelProvider'
import Sessions from './Sessions'
import SettingsDialog from './SettingsDialog'
import PluginsDialog from './PluginsDialog'
import SystemMonitor from './SystemMonitor'
import RAGDialog from './RAGDialog'
import { useQueryState } from 'nuqs'
import { Skeleton } from '@/components/ui/skeleton'
import GenerationSettings from './GenerationSettings'
import PersonaDialog from './PersonaDialog'
import Scratchpad from './Scratchpad'
import { Pin, Server } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { WorkspaceSelector } from './WorkspaceSelector'

const SidebarHeader = () => (
  <div className="flex items-center gap-2">
    <Icon type="agno" size="xs" />
    <span className="text-xs font-medium uppercase text-white">Lumina UI</span>
  </div>
)

const NewChatButton = ({
  disabled,
  onClick
}: {
  disabled: boolean
  onClick: () => void
}) => (
  <Button
    onClick={onClick}
    disabled={disabled}
    size="lg"
    className="h-9 w-full rounded-xl bg-primary text-xs font-medium text-background hover:bg-primary/80"
  >
    <Icon type="plus-icon" size="xs" className="text-background" />
    <span className="uppercase">New Chat</span>
  </Button>
)

const ModelDisplay = ({ model }: { model: string }) => (
  <div className="flex h-9 w-full items-center gap-3 rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium uppercase text-muted">
    {(() => {
      const icon = getProviderIcon(model)
      return icon ? <Icon type={icon} className="shrink-0" size="xs" /> : null
    })()}
    {model}
  </div>
)

const Sidebar = () => {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const { clearChat, focusChatInput, initialize } = useChatActions()
  const {
    messages,
    isEndpointActive,
    selectedModel,
    isCompareMode,
    setIsCompareMode,
    hydrated,
    isEndpointLoading,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen
  } = useStore()
  const [isMounted, setIsMounted] = useState(false)
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false)
  const [agentId] = useQueryState('agent')
  const [, setSessionId] = useQueryState('session')

  const router = useRouter()

  useEffect(() => {
    setIsMounted(true)
    if (hydrated) initialize()
  }, [initialize, hydrated])

  const handleNewChat = () => {
    clearChat()
    setSessionId(null)
    focusChatInput()
  }

  return (
    <>
      {/* Mobile Backdrop overlay */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      <motion.aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen shrink-0 grow-0 flex-col overflow-hidden px-2 py-3 font-dmmono bg-background/95 backdrop-blur-md shadow-2xl transition-transform duration-300 md:relative md:translate-x-0 ${
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        initial={{ width: '16rem' }}
        animate={{ width: isCollapsed ? '2.5rem' : '16rem' }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      >
      <motion.button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="absolute right-2 top-2 z-10 p-1"
        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        type="button"
        whileTap={{ scale: 0.95 }}
      >
        <Icon
          type="sheet"
          size="xs"
          className={`transform ${isCollapsed ? 'rotate-180' : 'rotate-0'}`}
        />
      </motion.button>
      <motion.div
        className="flex flex-col h-full w-60 space-y-5 pb-4"
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: isCollapsed ? 0 : 1, x: isCollapsed ? -20 : 0 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        style={{
          pointerEvents: isCollapsed ? 'none' : 'auto'
        }}
      >
        <SidebarHeader />
        <NewChatButton
          disabled={messages.length === 0}
          onClick={handleNewChat}
        />
        <WorkspaceSelector />
        <Button
          onClick={() => setIsScratchpadOpen(!isScratchpadOpen)}
          size="lg"
          variant="outline"
          className="h-9 w-full rounded-xl border-primary/20 bg-accent text-xs font-medium text-primary hover:bg-accent/80"
        >
          <Pin size={14} className="text-primary mr-2" />
          <span className="uppercase">Not Defteri</span>
        </Button>
        {isMounted && (
          <>
            <motion.div
              className="flex w-full flex-col items-start gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, ease: 'easeInOut' }}
            >
              <div className="text-xs font-medium uppercase text-primary">
                Model Selector
              </div>
              {isEndpointLoading ? (
                <div className="flex w-full flex-col gap-2">
                  <Skeleton className="h-9 w-full rounded-xl" />
                </div>
              ) : (
                <>
                  <EntitySelector />
                  <div className="flex items-center justify-between w-full mt-2 bg-accent/50 p-2 rounded-xl border border-primary/10">
                    <label htmlFor="compare-mode" className="text-xs uppercase font-medium text-muted-foreground cursor-pointer">Compare Mode</label>
                    <input
                      id="compare-mode"
                      type="checkbox"
                      className="cursor-pointer h-4 w-4 rounded border-primary/50 text-primary focus:ring-primary"
                      checked={isCompareMode}
                      onChange={(e) => setIsCompareMode(e.target.checked)}
                    />
                  </div>
                  {isCompareMode && (
                    <div className="w-full mt-2">
                      <EntitySelector isSecond />
                    </div>
                  )}
                </>
              )}
            </motion.div>
            <Sessions />
            
            <div className="mt-auto flex flex-col gap-2 pt-4">
              <SystemMonitor />
              <RAGDialog />
              <GenerationSettings />
              <PersonaDialog />
              <PluginsDialog />
              <SettingsDialog />
              <Button
                onClick={() => router.push('/admin')}
                variant="ghost"
                className="w-full justify-start text-xs font-medium uppercase text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
              >
                <Server size={14} className="mr-2" />
                Admin Panel
              </Button>
            </div>
          </>
        )}
      </motion.div>
    </motion.aside>
    <Scratchpad isOpen={isScratchpadOpen} onClose={() => setIsScratchpadOpen(false)} />
    </>
  )
}

export default Sidebar
