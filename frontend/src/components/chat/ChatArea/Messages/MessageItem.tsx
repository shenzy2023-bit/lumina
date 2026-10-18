import Icon from '@/components/ui/icon'
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer'
import { useStore } from '@/store'
import type { ChatMessage } from '@/types/os'
import Videos from './Multimedia/Videos'
import Images from './Multimedia/Images'
import Audios from './Multimedia/Audios'
import { memo, useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import AgentThinkingLoader from './AgentThinkingLoader'
import { CouncilViewer } from './CouncilViewer'
import ChartViewer from './ChartViewer'
import { branchSessionAPI } from '@/api/os'
import { toast } from 'sonner'
import { Pin, GitBranch, BookmarkPlus, Brain, ChevronDown, Archive, Trophy, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import DocumentExporter from './DocumentExporter'
import { ResearchDossierViewer } from './ResearchDossierViewer'
import AgentTimeline from './AgentTimeline'

interface MessageProps {
  message: ChatMessage
  runIndex?: number
}

const ThinkingAccordion = ({ thinkingText }: { thinkingText: string }) => {
  const [isOpen, setIsOpen] = useState(false)
  if (!thinkingText.trim()) return null

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-violet-500/30 bg-violet-950/20 text-xs">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2 text-left font-medium text-violet-300 hover:bg-violet-900/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-violet-400 animate-pulse" />
          <span>Düşünce Süreci & Mantık Akışı</span>
          <span className="text-[10px] text-violet-400/70 font-mono bg-violet-900/40 px-1.5 py-0.5 rounded">
            Deep Thinking
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-violet-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : 'rotate-0'
          }`}
        />
      </button>

      {isOpen && (
        <div className="border-t border-violet-500/20 bg-violet-950/30 p-3 font-mono text-[11px] leading-relaxed text-violet-200/90 whitespace-pre-wrap max-h-72 overflow-y-auto">
          {thinkingText}
        </div>
      )}
    </div>
  )
}

const extractCodeFiles = (content: string) => {
  if (!content) return []
  const regex = /```([a-zA-Z0-9_\-\.]+)?\n([\s\S]*?)```/g
  const files: { filename: string; code: string }[] = []
  let match
  let fileIndex = 1
  while ((match = regex.exec(content)) !== null) {
    const lang = (match[1] || 'txt').trim().toLowerCase()
    const code = match[2]
    let filename = `file_${fileIndex}.${lang}`
    const firstLineMatch = code.match(/^(?:\/\/\s*|#\s*|\/\*\s*)([a-zA-Z0-9_\-\.]+\.[a-zA-Z0-9]+)/)
    if (firstLineMatch) {
      filename = firstLineMatch[1]
    } else if (lang === 'html') {
      filename = fileIndex === 1 ? 'index.html' : `page_${fileIndex}.html`
    } else if (lang === 'css') {
      filename = 'styles.css'
    } else if (lang === 'js' || lang === 'javascript') {
      filename = fileIndex === 1 ? 'script.js' : `module_${fileIndex}.js`
    } else if (lang === 'ts' || lang === 'typescript') {
      filename = fileIndex === 1 ? 'index.ts' : `module_${fileIndex}.ts`
    } else if (lang === 'py' || lang === 'python') {
      filename = fileIndex === 1 ? 'main.py' : `module_${fileIndex}.py`
    }
    files.push({ filename, code })
    fileIndex++
  }
  return files
}

const handleExportZip = async (content: string) => {
  const files = extractCodeFiles(content)
  if (files.length === 0) {
    toast.info('İndirilecek kod bloğu bulunamadı.')
    return
  }
  try {
    const JSZip = (await import('jszip')).default
    const zip = new JSZip()
    files.forEach((f) => {
      zip.file(f.filename, f.code)
    })
    const blob = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `project_${Date.now()}.zip`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success(`${files.length} dosya ZIP projesi olarak indirildi!`)
  } catch {
    toast.error('ZIP oluşturulurken hata oluştu.')
  }
}

const renderContentWithCharts = (text: string) => {
  if (!text) return null
  
  if (text.includes('<council_')) {
    return <CouncilViewer content={text} />
  }

  const chartRegex = /<chart\s+type=["'](.*?)["'](?:\s+title=["'](.*?)["'])?>([\s\S]*?)<\/chart>/gi;
  const elements = [];
  let lastIndex = 0;
  let match;

  while ((match = chartRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      elements.push(
        <MarkdownRenderer key={`md-${lastIndex}`}>
          {text.substring(lastIndex, match.index)}
        </MarkdownRenderer>
      );
    }

    const type = match[1];
    const title = match[2];
    const dataStr = match[3].trim();
    let data = [];
    try {
      data = JSON.parse(dataStr);
    } catch (e) {
      console.error("Chart JSON parse error:", e);
    }

    elements.push(
      <ChartViewer key={`chart-${match.index}`} type={type} title={title} data={data} />
    );

    lastIndex = chartRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    elements.push(
      <MarkdownRenderer key={`md-${lastIndex}`}>
        {text.substring(lastIndex)}
      </MarkdownRenderer>
    );
  }

  return <>{elements}</>;
}

const renderMessageBody = (text: string) => {
  if (!text) return null
  
  const thinkMatch = text.match(/<think>([\s\S]*?)(?:<\/think>|$)/i)
  const thinkingPart = thinkMatch ? thinkMatch[1].trim() : ''
  const mainText = thinkMatch ? text.replace(/<think>[\s\S]*?(?:<\/think>|$)/i, '').trim() : text

  return (
    <div className="flex w-full flex-col">
      {thinkingPart && <ThinkingAccordion thinkingText={thinkingPart} />}
      {renderContentWithCharts(mainText)}
    </div>
  )
}

const AgentMessage = ({ message, runIndex }: MessageProps) => {
  const { streamingErrorMessage, authToken } = useStore()
  const [sessionToken, setSessionToken] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) setSessionToken(session.access_token)
    })
  }, [])

  const authHeaders = useMemo<Record<string, string>>(() => {
    const token = sessionToken || authToken
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
  }, [sessionToken, authToken])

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
        {renderMessageBody(message.content)}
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
          <AgentThinkingLoader statusMessage={message.statusMessage} />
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
        <AgentThinkingLoader statusMessage={message.statusMessage} />
      </div>
    )
  }

  if (message.content2 !== undefined) {
    const handlePickWinner = (winnerNum: 1 | 2) => {
      const store = useStore.getState()
      const winningContent = (winnerNum === 1 ? message.content : message.content2) || ''
      const winningModel = winnerNum === 1 ? (message.modelName || 'Model 1') : (message.modelName2 || 'Model 2')
      const winningTime = winnerNum === 1 ? message.time : message.time2

      store.setMessages((prev: ChatMessage[]) =>
        prev.map((m) =>
          m === message
            ? {
                ...m,
                content: winningContent,
                content2: undefined,
                modelName: winningModel,
                modelName2: undefined,
                time: winningTime,
                time2: undefined
              }
            : m
        )
      )
      toast.success(`🏆 '${winningModel}' kazanan olarak seçildi ve sohbete eklendi!`)
    }

    return (
      <div className="flex w-full flex-col font-dmmono">
        <div className="flex w-full gap-4">
          {/* Model 1 */}
          <div className="flex-1 flex flex-col justify-between gap-2 p-4 rounded-xl border border-primary/20 bg-accent/30 relative">
            <div>
              <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] text-primary uppercase font-bold border border-primary/20 rounded-md">
                {message.modelName || 'Model 1'}
              </div>
              {message.streamingError ? (
                <p className="text-destructive text-sm">{message.content || 'Oops! Bir hata oluştu.'}</p>
              ) : (
                renderMessageBody(message.content)
              )}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/40">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handlePickWinner(1)}
                className="text-[11px] h-7 border-primary/30 hover:bg-primary/10 text-primary font-medium flex items-center gap-1.5"
              >
                <Trophy size={13} className="text-amber-400" />
                Bu Yanıtı Seç (Kazanan)
              </Button>
              {message.time && (
                <div className="text-[10px] text-primary/60">
                  {message.time}sn
                </div>
              )}
            </div>
          </div>
          
          {/* Model 2 */}
          <div className="flex-1 flex flex-col justify-between gap-2 p-4 rounded-xl border border-primary/20 bg-accent/30 relative">
            <div>
              <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] text-primary uppercase font-bold border border-primary/20 rounded-md">
                {message.modelName2 || 'Model 2'}
              </div>
              {message.streamingError2 ? (
                <p className="text-destructive text-sm">{message.content2 || 'Oops! Bir hata oluştu.'}</p>
              ) : (
                renderMessageBody(message.content2)
              )}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/40">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handlePickWinner(2)}
                className="text-[11px] h-7 border-primary/30 hover:bg-primary/10 text-primary font-medium flex items-center gap-1.5"
              >
                <Trophy size={13} className="text-amber-400" />
                Bu Yanıtı Seç (Kazanan)
              </Button>
              {message.time2 && (
                <div className="text-[10px] text-primary/60">
                  {message.time2}sn
                </div>
              )}
            </div>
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
            {extractCodeFiles(message.content || '').length >= 2 && (
              <button
                onClick={() => handleExportZip(message.content || '')}
                className="p-1 hover:bg-accent rounded text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 text-[11px]"
                title="Tüm kodları ZIP projesi olarak indir"
              >
                <Archive size={14} className="text-primary" />
                <span className="hidden sm:inline">Projeyi İndir</span>
              </button>
            )}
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
                  } catch {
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
            <button
              onClick={async () => {
                const store = useStore.getState();
                const activeProj = store.activeProject;
                if (!activeProj) {
                  toast.info('Lütfen önce bir çalışma alanı seçin veya oluşturun.');
                  store.setIsWorkspaceHubOpen(true);
                  return;
                }

                const rawContent = message.content || message.response_audio?.transcript || '';
                if (!rawContent.trim()) {
                  toast.error('Kaydedilecek içerik bulunamadı.');
                  return;
                }

                const snippet = rawContent.slice(0, 35).replace(/\n/g, ' ');
                const title = `Çıktı: ${snippet}${rawContent.length > 35 ? '...' : ''}`;

                const newArtifact = {
                  id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  title,
                  content: rawContent,
                  kind: 'note',
                  project_id: activeProj.id,
                  updated_at: new Date().toISOString(),
                };

                // 0ms instant optimistic save to local store
                store.addWorkspaceArtifact(activeProj.id, newArtifact);
                toast.success(`'${activeProj.name}' çalışma alanına kaydedildi!`);

                // Background sync if session exists
                try {
                  const { supabase } = await import('@/lib/supabase');
                  const { data: { session } } = await supabase.auth.getSession();
                  const token = session?.access_token || store.authToken;
                  if (token) {
                    await fetch(new URL(`/api/projects/${activeProj.id}/artifacts`, window.location.origin).toString(), {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                      },
                      body: JSON.stringify({
                        title: newArtifact.title,
                        content: newArtifact.content,
                        kind: 'note'
                      })
                    });
                  }
                } catch {
                  // Saved locally, no interruption
                }
              }}
              className="p-1 hover:bg-accent rounded text-muted-foreground hover:text-primary transition-colors"
              title="Çalışma alanına kaydet"
            >
              <BookmarkPlus size={14} />
            </button>
            <DocumentExporter content={message.content || ''} modelName={message.modelName} />
          </div>
        </div>
        {message.researchDossier ? (
          <ResearchDossierViewer
            dossier={message.researchDossier}
            mainContent={message.content}
            modelName={message.modelName}
          />
        ) : (
          <>
            <AgentTimeline run={message.agentRun} authHeaders={authHeaders} />
            <div className="text-md rounded-lg font-geist text-secondary prose-p:my-2">
              {messageContent}
            </div>
            {message.sources && message.sources.length > 0 && (
              <div className="mt-4 border-t border-border/50 pt-3 font-geist">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-primary mb-2.5">
                  <Globe size={14} className="text-primary" />
                  <span>İncelenen Web Kaynakları ({message.sources.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {message.sources.map((s, idx) => {
                    let domain = ''
                    try {
                      domain = new URL(s.url).hostname.replace('www.', '')
                    } catch {
                      domain = s.url
                    }
                    return (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-col justify-between p-2.5 rounded-xl border border-border/60 bg-accent/40 hover:border-primary/40 hover:bg-accent/70 transition group"
                      >
                        <span className="text-xs font-medium text-foreground group-hover:text-primary line-clamp-2 leading-snug">
                          {s.title || domain}
                        </span>
                        <div className="flex items-center gap-1 mt-2 text-[10px] text-muted-foreground font-mono">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary/70" />
                          <span className="truncate">{domain}</span>
                        </div>
                      </a>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}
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
        {message.images && message.images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {message.images.map((img, idx) => (
              <img key={idx} src={img.url} alt="attached" className="max-w-[300px] max-h-[300px] object-contain rounded-md border border-primary/20" />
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
