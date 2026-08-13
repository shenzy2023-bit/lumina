'use client'

import { Button } from '@/components/ui/button'
import { EntitySelector } from '@/components/chat/Sidebar/EntitySelector'
import useChatActions from '@/hooks/useChatActions'
import { useStore } from '@/store'
import { motion } from 'framer-motion'
import { useState, useEffect } from 'react'
import Icon from '@/components/ui/icon'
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
import { Pin, Server, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { WorkspaceSelector } from './WorkspaceSelector'

const SidebarHeader = () => (
  <div className="flex items-center gap-3 px-1">
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-lg shadow-brand/20">
      <Icon type="agno" size="xs" />
    </span>
    <div className="min-w-0">
      <span className="block truncate font-dmmono text-xs font-semibold uppercase tracking-[0.18em] text-white">
        Lumina
      </span>
      <span className="mt-0.5 block text-[10px] uppercase tracking-[0.14em] text-muted">
        AI workspace
      </span>
    </div>
  </div>
)

const SidebarSection = ({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) => (
  <section className="space-y-2" aria-label={label}>
    <p className="lumina-label px-1">{label}</p>
    {children}
  </section>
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
    className="touch-target h-11 w-full rounded-xl bg-brand text-xs font-semibold uppercase tracking-[0.08em] text-white shadow-lg shadow-brand/20 hover:bg-brand/90"
  >
    <Icon type="plus-icon" size="xs" className="text-white" />
    <span>Yeni sohbet</span>
  </Button>
)

const Sidebar = () => {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const { clearChat, focusChatInput, initialize } = useChatActions()
  const {
    isCompareMode,
    setIsCompareMode,
    hydrated,
    isEndpointLoading,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen
  } = useStore()
  const [isMounted, setIsMounted] = useState(false)
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false)
  const [, setSessionId] = useQueryState('session')
  const router = useRouter()

  useEffect(() => {
    setIsMounted(true)
    if (hydrated) initialize()
  }, [initialize, hydrated])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileSidebarOpen(false)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [setIsMobileSidebarOpen])

  const handleNewChat = () => {
    clearChat()
    setSessionId(null)
    setIsMobileSidebarOpen(false)
    focusChatInput()
  }

  return (
    <>
      {isMobileSidebarOpen && (
        <button
          type="button"
          aria-label="Menüyü kapat"
          className="fixed inset-0 z-40 cursor-default bg-black/65 backdrop-blur-sm md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      <motion.aside
        className={`safe-area-x fixed inset-y-0 left-0 z-50 flex h-[100dvh] max-w-[92vw] shrink-0 grow-0 flex-col overflow-hidden border-r border-white/[0.08] bg-background/95 px-3 py-4 font-dmmono shadow-2xl shadow-black/40 backdrop-blur-xl transition-transform duration-300 md:relative md:max-w-none md:translate-x-0 ${
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        initial={{ width: '18rem' }}
        animate={{ width: isCollapsed ? '3.5rem' : '18rem' }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        aria-label="Ana menü"
      >
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen(false)}
          className="touch-target absolute right-2 top-3 z-10 flex items-center justify-center rounded-xl text-muted transition-colors hover:bg-white/[0.08] hover:text-white md:hidden"
          aria-label="Menüyü kapat"
        >
          <X className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setIsCollapsed((value) => !value)}
          className="touch-target absolute right-2 top-3 z-10 hidden items-center justify-center rounded-xl text-muted transition-colors hover:bg-white/[0.08] hover:text-white md:flex"
          aria-label={isCollapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
        >
          <Icon
            type="sheet"
            size="xs"
            className={isCollapsed ? 'rotate-180' : ''}
          />
        </button>

        <motion.div
          className="flex h-full w-full flex-col gap-5 overflow-hidden pb-2 md:w-[16.5rem]"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: isCollapsed ? 0 : 1, x: isCollapsed ? -20 : 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          style={{ pointerEvents: isCollapsed ? 'none' : 'auto' }}
        >
          <div className="pr-10">
            <SidebarHeader />
          </div>

          <div className="space-y-3">
            <NewChatButton
              disabled={isEndpointLoading}
              onClick={handleNewChat}
            />
            <WorkspaceSelector />
          </div>

          {isMounted && (
            <div className="scrollbar-none flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
              <SidebarSection label="Model ve mod">
                {isEndpointLoading ? (
                  <Skeleton className="h-11 w-full rounded-xl" />
                ) : (
                  <>
                    <EntitySelector />
                    <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 text-xs font-medium text-secondary transition-colors hover:border-brand/25 hover:bg-brand/[0.06]">
                      <span>Karşılaştırma modu</span>
                      <input
                        id="compare-mode"
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer rounded border-white/30 bg-background text-brand accent-brand focus:ring-2 focus:ring-brand/30"
                        checked={isCompareMode}
                        onChange={(e) => setIsCompareMode(e.target.checked)}
                      />
                    </label>
                    {isCompareMode && <EntitySelector isSecond />}
                  </>
                )}
              </SidebarSection>

              <SidebarSection label="Oturumlar">
                <Sessions />
              </SidebarSection>

              <SidebarSection label="Araçlar ve ayarlar">
                <div className="space-y-1">
                  <Button
                    onClick={() => setIsScratchpadOpen((value) => !value)}
                    variant="outline"
                    className="touch-target h-11 w-full justify-start rounded-xl border-white/[0.1] bg-white/[0.025] text-xs font-medium text-secondary hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
                  >
                    <Pin className="mr-2 h-4 w-4 text-brand" />
                    Not defteri
                  </Button>
                  <SystemMonitor />
                  <RAGDialog />
                  <GenerationSettings />
                  <PersonaDialog />
                  <PluginsDialog />
                  <SettingsDialog />
                </div>
              </SidebarSection>
            </div>
          )}

          <div className="border-t border-white/[0.08] pt-3">
            <Button
              onClick={() => {
                setIsMobileSidebarOpen(false)
                router.push('/admin')
              }}
              variant="ghost"
              className="touch-target h-11 w-full justify-start rounded-xl text-xs font-medium text-muted hover:bg-brand/[0.08] hover:text-brand"
            >
              <Server className="mr-2 h-4 w-4" />
              Yönetim merkezi
            </Button>
          </div>
        </motion.div>
      </motion.aside>
      <Scratchpad
        isOpen={isScratchpadOpen}
        onClose={() => setIsScratchpadOpen(false)}
      />
    </>
  )
}

export default Sidebar
