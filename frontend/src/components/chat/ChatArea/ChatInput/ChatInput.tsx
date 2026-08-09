'use client'
import React, { useState } from 'react'
import { toast } from 'sonner'
import { TextArea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'
import useAIChatStreamHandler from '@/hooks/useAIStreamHandler'
import Icon from '@/components/ui/icon'
import type { IconType } from '@/components/ui/icon/types'
import VoiceControls from './VoiceControls'

const ChatInput = () => {
  const { 
    chatInputRef, attachedFiles, setAttachedFiles,
    isFastMode, setIsFastMode,
    isWebSearch, setIsWebSearch,
    isImageMode, setIsImageMode,
    isOpenInterpreter, setIsOpenInterpreter,
    isCouncilMode, setIsCouncilMode,
    messages
  } = useStore()
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const { handleStreamResponse, cancelStream } = useAIChatStreamHandler()
  const [inputMessage, setInputMessage] = useState('')
  const isMem0 = useStore((state) => state.isMem0)
  const isAgentMode = useStore((state) => state.isAgentMode)
  const setIsAgentMode = useStore((state) => state.setIsAgentMode)
  const isStreaming = useStore((state) => state.isStreaming)

  // Last assistant message for TTS auto-speak
  const lastAssistantMessage = [...messages].reverse().find(
    m => m.role === 'agent' && m.content && m.content !== '...' && m.content !== ''
  )

  const handleSubmit = async () => {
    if (!inputMessage.trim() && attachedFiles.length === 0) return
    const currentMessage = inputMessage
    setInputMessage('')

    let finalMessage = currentMessage
    if (attachedFiles.length > 0) {
      const filesContext = attachedFiles
        .map((f) => `[Dosya: ${f.name}]\n\`\`\`\n${f.content}\n\`\`\``)
        .join('\n\n')
      const promptText = currentMessage.trim() || 'Lütfen ekteki dosyayı incele.'
      finalMessage = `${filesContext}\n\n${promptText}`
    }

    try {
      await handleStreamResponse(finalMessage)
      setAttachedFiles([])
    } catch (error) {
      toast.error(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const validExtensions = ['.txt', '.md', '.json', '.js', '.ts', '.tsx', '.jsx', '.html', '.css', '.py', '.csv', '.xml', '.pdf']
      const isValidType = file.type.startsWith('text/') || file.type.includes('json') || file.type.includes('xml') || file.type === 'application/pdf'
      const hasValidExt = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext))
      
      if (!isValidType && !hasValidExt) {
        toast.error('Sadece metin tabanlı dosyalar destekleniyor.')
        e.target.value = ''
        return
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error('Dosya çok büyük (Maks 2MB).')
        e.target.value = ''
        return
      }

      const reader = new FileReader()
      reader.onload = (event) => {
        const content = event.target?.result as string
        setAttachedFiles((prev) => [...prev, { name: file.name, content }])
        toast.success(`${file.name} eklendi.`)
      }
      reader.onerror = () => toast.error('Dosya okunamadı.')
      
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        reader.readAsDataURL(file)
      } else {
        reader.readAsText(file)
      }
    }
    e.target.value = ''
  }

  const removeFile = (indexToRemove: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== indexToRemove))
  }

  return (
    <div className="relative mx-auto mb-1 flex w-full max-w-3xl flex-col items-center justify-center font-geist">
      {/* Attached Files */}
      {attachedFiles.length > 0 && (
        <div className="flex w-full flex-wrap gap-2 pb-2 pl-14 pr-14">
          {attachedFiles.map((file, idx) => (
            <div key={idx} className="flex items-center gap-1 rounded-md bg-accent/50 px-3 py-1.5 text-xs font-medium text-primary">
              <Icon type="document" size="xs" />
              <span className="max-w-[150px] truncate">{file.name}</span>
              <button onClick={() => removeFile(idx)} className="ml-1 rounded-full p-0.5 hover:bg-background hover:text-red-400">
                <Icon type="x" size="xs" />
              </button>
            </div>
          ))}
        </div>
      )}
      
      <div className="flex w-full items-end justify-center gap-x-2">
        <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden"
          accept=".txt,.md,.json,.js,.ts,.tsx,.jsx,.html,.css,.py,.csv,.xml,.pdf,text/*,application/pdf" />

        <div className="flex flex-col w-full gap-2">
          {/* Plugin Toggles */}
          <div className="flex w-full flex-wrap gap-2 px-4">
            {[
              { key: 'fast', label: 'Hızlı', icon: 'zap', state: isFastMode, toggle: () => setIsFastMode(!isFastMode) },
              { key: 'web', label: 'İnternette Ara', icon: 'globe', state: isWebSearch, toggle: () => setIsWebSearch(!isWebSearch) },
              { key: 'img', label: 'Görüntü Üret', icon: 'image', state: isImageMode, toggle: () => setIsImageMode(!isImageMode) },
              { key: 'interp', label: 'Interpreter', icon: 'terminal', state: isOpenInterpreter, toggle: () => setIsOpenInterpreter(!isOpenInterpreter) },
              { key: 'agent', label: 'Agent', icon: 'bot', state: isAgentMode, toggle: () => setIsAgentMode(!isAgentMode) },
              { key: 'council', label: 'Konsey', icon: 'users', state: isCouncilMode, toggle: () => setIsCouncilMode(!isCouncilMode) },
            ].map(({ key, label, icon, state, toggle }) => (
              <Button key={key} variant="ghost" size="sm" onClick={toggle}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  state ? 'bg-primary text-primaryAccent' : 'bg-accent text-muted-foreground hover:bg-accent/80 hover:text-primary'
                }`}>
              <Icon type={icon as IconType} size="xxs" className="mr-1.5" />{label}
              </Button>
            ))}
          </div>

          <div className="flex w-full items-end gap-2">
            <Button onClick={() => fileInputRef.current?.click()} size="icon" variant="ghost"
              className="mb-1 rounded-xl p-3 text-muted-foreground hover:bg-accent/50 hover:text-primary transition-colors">
              <Icon type="paperclip" size="sm" />
            </Button>

            <TextArea
              placeholder="Ask anything…"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.shiftKey && !isStreaming) {
                  e.preventDefault()
                  handleSubmit()
                }
              }}
              className="w-full border border-accent bg-primaryAccent px-4 text-base text-primary focus:border-accent"
              disabled={isStreaming}
              ref={chatInputRef}
            />

            <div className="flex shrink-0 gap-1 mb-1">
              {/* Voice Controls (STT mic + TTS speaker) */}
              <VoiceControls
                onTranscript={(text) => setInputMessage(prev => prev ? `${prev} ${text}` : text)}
                textToSpeak={lastAssistantMessage?.content}
              />

              {/* Send / Stop */}
              {isStreaming ? (
                <Button onClick={cancelStream} size="icon" variant="outline"
                  className="rounded-xl p-5 border-red-500/50 text-red-400 hover:bg-red-500/10" title="Yanıtı durdur">
                  <Icon type="x" />
                </Button>
              ) : (
                <Button onClick={handleSubmit}
                  disabled={(!inputMessage.trim() && attachedFiles.length === 0) || isStreaming}
                  size="icon" className="rounded-xl bg-primary p-5 text-primaryAccent">
                  <Icon type="send" color="primaryAccent" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ChatInput
