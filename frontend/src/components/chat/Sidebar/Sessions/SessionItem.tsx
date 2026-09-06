import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { renameSessionAPI, getSessionAPI } from '@/api/os'
import { useQueryState } from 'nuqs'
import { SessionEntry, ChatMessage } from '@/types/os'
import { Button } from '../../../ui/button'
import useSessionLoader from '@/hooks/useSessionLoader'
import { deleteSessionAPI } from '@/api/os'
import { useStore } from '@/store'
import { toast } from 'sonner'
import Icon from '@/components/ui/icon'
import { useState } from 'react'
import DeleteSessionModal from './DeleteSessionModal'
import useChatActions from '@/hooks/useChatActions'
import { truncateText, cn } from '@/lib/utils'

interface ExportRun {
  run_input?: string
  content?: string | object
  created_at?: number
}

interface ExportSessionResponse {
  runs?: ExportRun[]
  memory?: {
    runs?: ExportRun[]
    chats?: ExportRun[]
  }
}

type SessionItemProps = SessionEntry & {
  isSelected: boolean
  currentSessionId: string | null
  onSessionClick: () => void
}
const SessionItem = ({
  session_name: title,
  session_id,
  isSelected,
  currentSessionId,
  onSessionClick
}: SessionItemProps) => {
  const [agentId] = useQueryState('agent')
  const [teamId] = useQueryState('team')
  const [dbId] = useQueryState('db_id')
  const [, setSessionId] = useQueryState('session')
  const authToken = useStore((state) => state.authToken)
  const messages = useStore((state) => state.messages)
  const { getSession } = useSessionLoader()
  const { sessionsData, setSessionsData, mode } = useStore()
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const { clearChat } = useChatActions()
  const [isEditing, setIsEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(title)

  const submitRename = async () => {
    if (editTitle.trim() === '' || editTitle === title) {
      setIsEditing(false)
      setEditTitle(title)
      return
    }
    try {
      await renameSessionAPI(session_id, editTitle, authToken)
      if (sessionsData) {
        setSessionsData(
          sessionsData.map((s) =>
            s.session_id === session_id ? { ...s, session_name: editTitle } : s
          )
        )
      }
      setIsEditing(false)
      toast.success('Session renamed')
    } catch {
      toast.error('Failed to rename session')
    }
  }

  const handleRenameKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      submitRename()
    } else if (e.key === 'Escape') {
      setIsEditing(false)
      setEditTitle(title)
    }
  }

  const handleGetSession = async () => {
    if (!(agentId || teamId || dbId)) return

    onSessionClick()
    await getSession(
      {
        entityType: mode,
        agentId,
        teamId,
        dbId: dbId ?? ''
      },
      session_id
    )
    setSessionId(session_id)
  }

  const handleDeleteSession = async () => {
    if (!(agentId || teamId || dbId)) return
    setIsDeleting(true)
    try {
      const response = await deleteSessionAPI(session_id, null, null, authToken)

      if (response?.status === 'success' && sessionsData) {
        setSessionsData(sessionsData.filter((s) => s.session_id !== session_id))
        // If the deleted session was the active one, clear the chat
        if (currentSessionId === session_id) {
          setSessionId(null)
          clearChat()
        }
        toast.success('Session deleted')
      } else {
        toast.error('Failed to delete session')
      }
    } catch (error) {
      toast.error(
        `Failed to delete session: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      setIsDeleteModalOpen(false)
      setIsDeleting(false)
    }
  }

  const handleExport = async (format: 'md' | 'json') => {
    try {
      let chatMessages = messages
      if (currentSessionId !== session_id || chatMessages.length === 0) {
        const response = (await getSessionAPI(
          session_id,
          dbId ?? undefined,
          authToken ?? undefined
        )) as unknown as ExportRun[] | ExportSessionResponse
        const now = Math.floor(Date.now() / 1000)
        if (Array.isArray(response)) {
          chatMessages = response.flatMap((run: ExportRun) => {
            const msgs: ChatMessage[] = []
            if (run?.run_input) {
              msgs.push({ role: 'user', content: run.run_input, created_at: run.created_at ?? now })
            }
            if (run?.content) {
              msgs.push({
                role: 'agent',
                content: typeof run.content === 'string' ? run.content : JSON.stringify(run.content),
                created_at: run.created_at ?? now
              })
            }
            return msgs
          })
        } else if (response && (response.runs || response.memory?.runs || response.memory?.chats)) {
          const runs = response.runs || response.memory?.runs || response.memory?.chats || []
          chatMessages = runs.flatMap((run: ExportRun) => {
            const msgs: ChatMessage[] = []
            if (run?.run_input) msgs.push({ role: 'user', content: run.run_input, created_at: run.created_at ?? now })
            if (run?.content) {
              msgs.push({
                role: 'agent',
                content: typeof run.content === 'string' ? run.content : JSON.stringify(run.content),
                created_at: run.created_at ?? now
              })
            }
            return msgs
          })
        }
      }

      if (!chatMessages || chatMessages.length === 0) {
        toast.info('Dışa aktarılacak mesaj bulunamadı')
        return
      }

      const safeTitle = (title || 'sohbet').replace(/[^a-zA-Z0-9_\-\u00C0-\u017F]/g, '_')
      let blob: Blob
      let filename: string

      if (format === 'json') {
        const jsonContent = JSON.stringify({ title, session_id, messages: chatMessages }, null, 2)
        blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' })
        filename = `${safeTitle}.json`
      } else {
        const mdContent = `# ${title || 'Lumina Sohbet'}\n\n` +
          chatMessages.map((m) => `### ${m.role === 'user' ? 'Kullanıcı' : 'Lumina'}\n\n${m.content}\n`).join('\n---\n\n')
        blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8;' })
        filename = `${safeTitle}.md`
      }

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      toast.success(`${format.toUpperCase()} olarak indirildi`)
    } catch {
      toast.error('Dışa aktarma başarısız oldu')
    }
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              'group flex h-11 w-full items-center justify-between rounded-lg px-3 py-2 transition-colors duration-200',
              isSelected
                ? 'cursor-default bg-primary/10'
                : 'cursor-pointer bg-background-secondary hover:bg-background-secondary/80'
            )}
            onClick={handleGetSession}
          >
            <div className="flex flex-1 flex-col gap-1 overflow-hidden">
              {isEditing ? (
                <input
                  autoFocus
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onKeyDown={handleRenameKey}
                  onBlur={submitRename}
                  className="w-full bg-transparent text-sm font-medium outline-none"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <h4
                  className={cn(
                    'truncate text-sm font-medium',
                    isSelected && 'text-primary'
                  )}
                >
                  {truncateText(title, 20)}
                </h4>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="transform opacity-0 transition-all duration-200 ease-in-out group-hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation()
                setIsDeleteModalOpen(true)
              }}
            >
              <Icon type="trash" size="xs" />
            </Button>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-52">
          <ContextMenuItem onClick={() => setIsEditing(true)}>
            <Icon type="edit" size="sm" className="mr-2" /> Yeniden Adlandır
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => handleExport('md')}>
            <Icon type="document" size="sm" className="mr-2" /> Dışa Aktar (Markdown)
          </ContextMenuItem>
          <ContextMenuItem onClick={() => handleExport('json')}>
            <Icon type="download" size="sm" className="mr-2" /> Dışa Aktar (JSON)
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-red-600 focus:text-red-600"
            onClick={() => setIsDeleteModalOpen(true)}
          >
            <Icon type="trash" size="sm" className="mr-2" /> Sil
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <DeleteSessionModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onDelete={handleDeleteSession}
        isDeleting={isDeleting}
      />
    </>
  )
}

export default SessionItem
