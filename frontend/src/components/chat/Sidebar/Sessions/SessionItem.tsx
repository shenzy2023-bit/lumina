import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { renameSessionAPI } from '@/api/os'
import { useQueryState } from 'nuqs'
import { SessionEntry } from '@/types/os'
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
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              'group flex min-h-11 w-full items-center justify-between rounded-xl border px-3 py-2 transition-colors duration-200',
              isSelected
                ? 'cursor-default border-brand/25 bg-brand/[0.09]'
                : 'cursor-pointer border-transparent bg-white/[0.02] hover:border-white/[0.08] hover:bg-white/[0.05]'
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
                  className="w-full bg-transparent text-sm font-medium text-white outline-none"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <h4
                  className={cn(
                    'truncate text-sm font-medium text-secondary',
                    isSelected && 'text-white'
                  )}
                >
                  {truncateText(title, 20)}
                </h4>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="touch-target h-9 w-9 transform text-muted opacity-70 transition-all duration-200 ease-in-out hover:text-red-300 sm:opacity-0 sm:group-hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation()
                setIsDeleteModalOpen(true)
              }}
            >
              <Icon type="trash" size="xs" />
            </Button>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-48">
          <ContextMenuItem onClick={() => setIsEditing(true)}>
            <Icon type="edit" size="sm" className="mr-2" /> Yeniden adlandır
          </ContextMenuItem>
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
