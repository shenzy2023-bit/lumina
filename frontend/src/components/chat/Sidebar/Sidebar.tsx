'use client'
import { Button } from '@/components/ui/button'
import { EntitySelector } from '@/components/chat/Sidebar/EntitySelector'
import useChatActions from '@/hooks/useChatActions'
import { useStore } from '@/store'
import { motion } from 'framer-motion'
import { useState, useEffect, useRef } from 'react'
import Icon from '@/components/ui/icon'
import Sessions from './Sessions'
import SettingsDialog from './SettingsDialog'
import PluginsDialog from './PluginsDialog'
import SystemMonitor from './SystemMonitor'
import RAGDialog from './RAGDialog'
import { useQueryState } from 'nuqs'
import { Skeleton } from '@/components/ui/skeleton'
import GenerationSettings from './GenerationSettings'
import Scratchpad from './Scratchpad'
import { Pin, ShieldCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { WorkspaceSelector } from './WorkspaceSelector'
import SecretAdminModal from './SecretAdminModal'
import { toast } from 'sonner'

const SidebarHeader = ({ onLogoClick }: { onLogoClick?: () => void }) => (
  <div
    className="flex items-center gap-2 cursor-pointer select-none"
    onClick={onLogoClick}
    title="Lumina UI"
  >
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

const Sidebar = () => {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const { clearChat, focusChatInput, initialize } = useChatActions()
  const {
    messages,
    isCompareMode,
    setIsCompareMode,
    hydrated,
    isEndpointLoading,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen
  } = useStore()
  const [isMounted, setIsMounted] = useState(false)
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false)
  const [isSecretAdminModalOpen, setIsSecretAdminModalOpen] = useState(false)
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false)
  const logoClickRef = useRef(0)
  const logoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [, setSessionId] = useQueryState('session')

  const router = useRouter()

  useEffect(() => {
    setIsMounted(true)
    if (hydrated) initialize()
    if (typeof window !== 'undefined' && localStorage.getItem('lumina_admin_unlocked') === 'true') {
      setIsAdminUnlocked(true)
    }
  }, [initialize, hydrated])

  // Secret keyboard combination: Ctrl + Shift + A (or Cmd + Shift + A)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        const savedKey = localStorage.getItem('lumina_admin_key')
        if (savedKey) {
          setIsAdminUnlocked((prev) => !prev)
          toast.info('Yönetici paneli görünürlüğü değiştirildi.')
        } else {
          setIsSecretAdminModalOpen(true)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Secret multi-tap on logo (5 clicks in 2.5 seconds)
  const handleLogoClick = () => {
    logoClickRef.current += 1
    if (logoClickRef.current >= 5) {
      logoClickRef.current = 0
      setIsSecretAdminModalOpen(true)
      return
    }
    if (logoTimeoutRef.current) clearTimeout(logoTimeoutRef.current)
    logoTimeoutRef.current = setTimeout(() => {
      logoClickRef.current = 0
    }, 2500)
  }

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
        className={`fixed inset-y-0 left-0 z-50 flex h-screen shrink-0 grow-0 flex-col overflow-hidden bg-background/95 px-2 py-3 font-dmmono shadow-2xl backdrop-blur-md transition-transform duration-300 md:relative md:translate-x-0 ${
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
          className="flex h-full w-60 flex-col space-y-5 pb-4"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: isCollapsed ? 0 : 1, x: isCollapsed ? -20 : 0 }}
          transition={{ duration: 0.3, ease: 'easeInOut' }}
          style={{
            pointerEvents: isCollapsed ? 'none' : 'auto'
          }}
        >
          <SidebarHeader onLogoClick={handleLogoClick} />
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
            <Pin size={14} className="mr-2 text-primary" />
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
                    <div className="mt-2 flex w-full items-center justify-between rounded-xl border border-primary/10 bg-accent/50 p-2">
                      <label
                        htmlFor="compare-mode"
                        className="text-muted-foreground cursor-pointer text-xs font-medium uppercase"
                      >
                        Compare Mode
                      </label>
                      <input
                        id="compare-mode"
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer rounded border-primary/50 text-primary focus:ring-primary"
                        checked={isCompareMode}
                        onChange={(e) => setIsCompareMode(e.target.checked)}
                      />
                    </div>
                    {isCompareMode && (
                      <div className="mt-2 w-full">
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
                <PluginsDialog />
                <SettingsDialog />
                {isAdminUnlocked && (
                  <Button
                    onClick={() => router.push('/admin')}
                    variant="ghost"
                    className="text-primary w-full justify-start text-xs font-medium uppercase transition-colors hover:bg-accent border border-primary/20"
                  >
                    <ShieldCheck size={14} className="mr-2 text-primary" />
                    Admin Panel
                  </Button>
                )}
              </div>
            </>
          )}
        </motion.div>
      </motion.aside>
      <Scratchpad
        isOpen={isScratchpadOpen}
        onClose={() => setIsScratchpadOpen(false)}
      />
      <SecretAdminModal
        isOpen={isSecretAdminModalOpen}
        onClose={() => setIsSecretAdminModalOpen(false)}
        onSuccess={() => setIsAdminUnlocked(true)}
      />
    </>
  )
}

export default Sidebar
