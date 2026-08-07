import Icon from '@/components/ui/icon'
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer'
import { useStore } from '@/store'
import type { ChatMessage } from '@/types/os'
import Videos from './Multimedia/Videos'
import Images from './Multimedia/Images'
import Audios from './Multimedia/Audios'
import { memo } from 'react'
import AgentThinkingLoader from './AgentThinkingLoader'
import { CouncilViewer } from './CouncilViewer'

import Tooltip from '@/components/ui/tooltip'
import { branchSessionAPI } from '@/api/os'
import { useQueryState } from 'nuqs'
import { toast } from 'sonner'
import { Pin, GitBranch } from 'lucide-react'

interface MessageProps {
  message: ChatMessage
  runIndex?: number
}

const AgentMessage = ({ message, runIndex }: MessageProps) => {
  const { streamingErrorMessage } = useStore()
  let messageContent
  if (message.streamingError) {
    const errorText = message.content || streamingErrorMessage || 'Bilinmeyen bir hata oluştu.';
    const isQuotaError = errorText.toLowerCase().includes('quota') || errorText.includes('429');
    
    messageContent = (
      <div className="flex flex-col gap-2 p-4 rounded-lg bg-red-950/30 border border-red-900/50">
        <p className="text-red-400 font-semibold">Oops! Bir hata oluştu:</p>
        <p className="text-red-300 text-sm whitespace-pre-wrap">{errorText}</p>
        {isQuotaError && (
          <div className="mt-2 p-3 bg-red-900/40 rounded border border-red-800">
            <p className="text-red-200 text-sm font-medium">💡 Çözüm Önerisi:</p>
            <p className="text-red-300 text-sm mt-1">Bu modelin ücretsiz kullanım limiti (kota) dolmuş. Lütfen ekranın üst kısmından (Model Seçimi) <b>gemini-1.5-flash</b> gibi başka bir model seçerek tekrar deneyin veya bir süre bekleyin.</p>
          </div>
        )}
      </div>
    )
  } else if (message.content) {
    messageContent = (
      <div className="flex w-full flex-col gap-4">
        {message.content.includes('<council_') ? (
          <CouncilViewer content={message.content} />
        ) : (
          <MarkdownRenderer>{message.content}</MarkdownRenderer>
        )}
        {message.videos && message.videos.length > 0 && (
          <Videos videos={message.videos} />
        )}
        {message.images && message.images.length > 0 && (
          <Images images={message.images} />
        )}
        {message.audio && message.audio.length > 0 && (
          <Audios audio={message.audio} />
        )}
      </div>
    )
  } else if (message.response_audio) {
    if (!message.response_audio.transcript) {
      messageContent = (
        <div className="mt-2 flex items-start">
          <AgentThinkingLoader />
        </div>
      )
    } else {
      messageContent = (
        <div className="flex w-full flex-col gap-4">
          <MarkdownRenderer>
            {message.response_audio.transcript}
          </MarkdownRenderer>
          {message.response_audio.content && message.response_audio && (
            <Audios audio={[message.response_audio]} />
          )}
        </div>
      )
    }
  } else {
    messageContent = (
      <div className="mt-2">
        <AgentThinkingLoader />
      </div>
    )
  }

  if (message.content2 !== undefined) {
    return (
      <div className="flex w-full flex-col font-dmmono">
        <div className="flex w-full gap-4">
          {/* Model 1 */}
          <div className="flex-1 flex flex-col gap-2 p-4 rounded-xl border border-primary/20 bg-accent/30 relative">
            <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] text-primary uppercase font-bold border border-primary/20 rounded-md">
              {message.modelName || 'Model 1'}
            </div>
            {message.streamingError ? (
              <p className="text-destructive text-sm">{message.content || 'Oops! Bir hata oluştu.'}</p>
            ) : (
              <MarkdownRenderer>{message.content}</MarkdownRenderer>
            )}
          </div>
          
          {/* Model 2 */}
          <div className="flex-1 flex flex-col gap-2 p-4 rounded-xl border border-primary/20 bg-accent/30 relative">
            <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] text-primary uppercase font-bold border border-primary/20 rounded-md">
              {message.modelName2 || 'Model 2'}
            </div>
            {message.streamingError2 ? (
              <p className="text-destructive text-sm">{message.content2 || 'Oops! Bir hata oluştu.'}</p>
            ) : (
              <MarkdownRenderer>{message.content2}</MarkdownRenderer>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-full font-dmmono group">
      <div className="mr-3 mt-1 flex shrink-0">
        <div className="rounded-xl border border-primary/10 bg-accent/50 p-1">
          <Icon type="agent" size="sm" className="text-primary" />
        </div>
      </div>
      <div className="w-[calc(100%-48px)] py-2 relative">
        <div className="mb-2 text-xs font-bold uppercase text-primary flex items-center justify-between">
          <span>{message.modelName || 'Lumina'}</span>
          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            {runIndex !== undefined && (
              <button 
                onClick={async () => {
                  try {
                    const params = new URLSearchParams(window.location.search);
                    const currentSession = params.get('session');
                    if (!currentSession) return;
                    
                    const res = await branchSessionAPI(currentSession, runIndex);
                    if (res && res.new_session_id) {
                      toast.success('Branched successfully!');
                      params.set('session', res.new_session_id);
                      window.history.pushState(null, '', `?${params.toString()}`);
                      window.dispatchEvent(new Event('popstate'));
                    }
                  } catch (e) {
                    toast.error('Failed to branch');
                  }
                }}
                className="p-1 hover:bg-accent rounded text-muted-foreground hover:text-primary transition-colors"
                title="Branch from here"
              >
                <GitBranch size={14} />
              </button>
            )}
            <button 
              onClick={() => {
                const store = useStore.getState();
                const currentPinned = store.pinnedItems || [];
                store.setPinnedItems([
                  ...currentPinned, 
                  { id: Date.now().toString(), content: message.content }
                ]);
                toast.success('Message pinned to Scratchpad');
              }}
              className="p-1 hover:bg-accent rounded text-muted-foreground hover:text-primary transition-colors"
              title="Pin to scratchpad"
            >
              <Pin size={14} />
            </button>
          </div>
        </div>
        <div className="text-md rounded-lg font-geist text-secondary prose-p:my-2">
          {messageContent}
        </div>
      </div>
    </div>
  )
}

const UserMessage = memo(({ message }: MessageProps) => {
  const fileRegex = /\[Dosya: (.*?)\]\n```\n([\s\S]*?)\n```(\n\n)?/g;
  const files = Array.from(message.content.matchAll(fileRegex)).map((m) => m[1]);
  const cleanContent = message.content.replace(fileRegex, '').trim();

  return (
    <div className="flex items-start gap-4 pt-4 text-start max-md:break-words">
      <div className="flex-shrink-0">
        <Icon type="user" size="sm" />
      </div>
      <div className="flex flex-col gap-2">
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {files.map((fileName, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1 rounded-md bg-accent/50 px-3 py-1.5 text-xs font-medium text-primary"
              >
                <Icon type="document" size="xs" />
                <span className="max-w-[200px] truncate">{fileName}</span>
              </div>
            ))}
          </div>
        )}
        {cleanContent && (
          <div className="text-md rounded-lg font-geist text-secondary">
            {cleanContent}
          </div>
        )}
      </div>
    </div>
  )
})

AgentMessage.displayName = 'AgentMessage'
UserMessage.displayName = 'UserMessage'
export { AgentMessage, UserMessage }
