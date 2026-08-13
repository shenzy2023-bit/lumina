'use client'
/* eslint-disable @next/next/no-img-element -- Local data URLs are used for immediate attachment previews. */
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
    chatInputRef,
    attachedFiles,
    setAttachedFiles,
    attachedImages,
    setAttachedImages,
    isFastMode,
    setIsFastMode,
    isWebSearch,
    setIsWebSearch,
    isImageMode,
    setIsImageMode,
    isCouncilMode,
    setIsCouncilMode,
    messages
  } = useStore()
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const imageInputRef = React.useRef<HTMLInputElement>(null)

  const { handleStreamResponse, cancelStream } = useAIChatStreamHandler()
  const [inputMessage, setInputMessage] = useState('')
  const initialPrompt = useStore((state) => state.initialPrompt)
  const setInitialPrompt = useStore((state) => state.setInitialPrompt)

  React.useEffect(() => {
    if (initialPrompt) {
      setInputMessage(initialPrompt)
      setInitialPrompt('')
      // Auto-focus input
      setTimeout(() => chatInputRef.current?.focus(), 50)
    }
  }, [initialPrompt, setInitialPrompt, chatInputRef])
  const isAgentMode = useStore((state) => state.isAgentMode)
  const setIsAgentMode = useStore((state) => state.setIsAgentMode)
  const isStreaming = useStore((state) => state.isStreaming)

  // Last assistant message for TTS auto-speak
  const lastAssistantMessage = [...messages]
    .reverse()
    .find(
      (m) =>
        m.role === 'agent' &&
        m.content &&
        m.content !== '...' &&
        m.content !== ''
    )

  const handleSubmit = async () => {
    if (
      !inputMessage.trim() &&
      attachedFiles.length === 0 &&
      attachedImages.length === 0
    )
      return
    const currentMessage = inputMessage
    setInputMessage('')

    let finalMessage = currentMessage
    if (attachedFiles.length > 0) {
      const filesContext = attachedFiles
        .map((f) => `[Dosya: ${f.name}]\n\`\`\`\n${f.content}\n\`\`\``)
        .join('\n\n')
      const promptText =
        currentMessage.trim() || 'Lütfen ekteki dosyayı incele.'
      finalMessage = `${filesContext}\n\n${promptText}`
    }

    setAttachedFiles([])
    setAttachedImages([])

    try {
      await handleStreamResponse(finalMessage)
    } catch (error) {
      toast.error(
        `Error: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const validExtensions = [
        '.txt',
        '.md',
        '.json',
        '.js',
        '.ts',
        '.tsx',
        '.jsx',
        '.html',
        '.css',
        '.py',
        '.csv',
        '.xml',
        '.pdf',
        '.xlsx'
      ]
      const isValidType =
        file.type.startsWith('text/') ||
        file.type.includes('json') ||
        file.type.includes('xml') ||
        file.type === 'application/pdf' ||
        file.type.includes('spreadsheet') ||
        file.type.includes('excel')
      const hasValidExt = validExtensions.some((ext) =>
        file.name.toLowerCase().endsWith(ext)
      )

      if (!isValidType && !hasValidExt) {
        toast.error('Desteklenmeyen dosya türü.')
        e.target.value = ''
        return
      }
      if (file.size > 2 * 1024 * 1024) {
        toast.error('Dosya çok büyük (Maks 2MB).')
        e.target.value = ''
        return
      }

      if (
        file.name.toLowerCase().endsWith('.xlsx') ||
        file.name.toLowerCase().endsWith('.csv')
      ) {
        const formData = new FormData()
        formData.append('file', file)
        toast.promise(
          fetch('/api/analyze/spreadsheet', {
            method: 'POST',
            body: formData
          })
            .then((res) => {
              if (!res.ok) throw new Error('Analiz başarısız')
              return res.json()
            })
            .then((data) => {
              const content = `Tablo Analizi: \n\`\`\`json\n${JSON.stringify(data.summary, null, 2)}\n\`\`\``
              setAttachedFiles((prev) => [
                ...prev,
                { name: file.name, content }
              ])
            }),
          {
            loading: `${file.name} analiz ediliyor...`,
            success: `${file.name} analizi tamamlandı.`,
            error: `${file.name} analizi başarısız oldu.`
          }
        )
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

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) {
        toast.error(`${file.name} geçerli bir resim değil.`)
        return
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`${file.name} boyutu çok büyük (Maks 5MB).`)
        return
      }

      const reader = new FileReader()
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string
        setAttachedImages((prev) => [...prev, { name: file.name, dataUrl }])
      }
      reader.onerror = () => toast.error('Resim okunamadı.')
      reader.readAsDataURL(file)
    })
    e.target.value = ''
  }

  const removeImage = (indexToRemove: number) => {
    setAttachedImages((prev) => prev.filter((_, i) => i !== indexToRemove))
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return

    let handledFile = false
    Array.from(items).forEach((item) => {
      if (item.type.indexOf('image/') !== -1) {
        const file = item.getAsFile()
        if (file) {
          handleImageFile(file)
          handledFile = true
        }
      } else if (item.kind === 'file') {
        const file = item.getAsFile()
        if (file) {
          handleTextFile(file)
          handledFile = true
        }
      }
    })

    if (handledFile) {
      e.preventDefault()
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const files = e.dataTransfer.files
    if (!files || files.length === 0) return

    Array.from(files).forEach((file) => {
      if (file.type.indexOf('image/') !== -1) {
        handleImageFile(file)
      } else {
        handleTextFile(file)
      }
    })
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleTextFile = (file: File) => {
    const validExtensions = [
      '.txt',
      '.md',
      '.json',
      '.js',
      '.ts',
      '.tsx',
      '.jsx',
      '.html',
      '.css',
      '.py',
      '.csv',
      '.xml',
      '.pdf',
      '.xlsx'
    ]
    const isValidType =
      file.type.startsWith('text/') ||
      file.type.includes('json') ||
      file.type.includes('xml') ||
      file.type === 'application/pdf' ||
      file.type.includes('spreadsheet') ||
      file.type.includes('excel')
    const hasValidExt = validExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    )

    if (!isValidType && !hasValidExt) {
      toast.error(`${file.name}: Desteklenmeyen dosya türü.`)
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error(`${file.name}: Dosya çok büyük (Maks 2MB).`)
      return
    }

    if (
      file.name.toLowerCase().endsWith('.xlsx') ||
      file.name.toLowerCase().endsWith('.csv')
    ) {
      const formData = new FormData()
      formData.append('file', file)
      toast.promise(
        fetch('/api/analyze/spreadsheet', {
          method: 'POST',
          body: formData
        })
          .then((res) => {
            if (!res.ok) throw new Error('Analiz başarısız')
            return res.json()
          })
          .then((data) => {
            const content = `Tablo Analizi: \n\`\`\`json\n${JSON.stringify(data.summary, null, 2)}\n\`\`\``
            setAttachedFiles((prev) => [...prev, { name: file.name, content }])
          }),
        {
          loading: `${file.name} analiz ediliyor...`,
          success: `${file.name} analizi tamamlandı.`,
          error: `${file.name} analizi başarısız oldu.`
        }
      )
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      setAttachedFiles((prev) => [...prev, { name: file.name, content }])
      toast.success(`${file.name} eklendi.`)
    }
    reader.onerror = () => toast.error(`${file.name}: Dosya okunamadı.`)

    if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
      reader.readAsDataURL(file)
    } else {
      reader.readAsText(file)
    }
  }

  const handleImageFile = (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error(`${file.name} boyutu çok büyük (Maks 5MB).`)
      return
    }
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      setAttachedImages((prev) => [...prev, { name: file.name, dataUrl }])
    }
    reader.onerror = () => toast.error(`${file.name}: Resim okunamadı.`)
    reader.readAsDataURL(file)
  }

  return (
    <div
      className="relative mx-auto mb-1 flex w-full max-w-3xl flex-col items-center justify-center font-geist"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {/* Attached Files */}
      {attachedFiles.length > 0 && (
        <div className="flex w-full flex-wrap gap-2 pb-2 pl-14 pr-14">
          {attachedFiles.map((file, idx) => (
            <div
              key={idx}
              className="flex items-center gap-1 rounded-md bg-accent/50 px-3 py-1.5 text-xs font-medium text-primary"
            >
              <Icon type="document" size="xs" />
              <span className="max-w-[150px] truncate">{file.name}</span>
              <button
                onClick={() => removeFile(idx)}
                className="ml-1 rounded-full p-0.5 hover:bg-background hover:text-red-400"
              >
                <Icon type="x" size="xs" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Attached Images */}
      {attachedImages.length > 0 && (
        <div className="flex w-full flex-wrap gap-2 pb-2 pl-14 pr-14">
          {attachedImages.map((img, idx) => (
            <div
              key={idx}
              className="relative h-16 w-16 overflow-hidden rounded-md border border-accent"
            >
              <img
                src={img.dataUrl}
                alt={img.name}
                className="h-full w-full object-cover"
              />
              <button
                onClick={() => removeImage(idx)}
                className="touch-target absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-muted hover:text-red-300"
              >
                <Icon type="x" size="xs" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="lumina-card flex w-full items-end justify-center gap-x-2 p-2 sm:p-2.5">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          accept=".txt,.md,.json,.js,.ts,.tsx,.jsx,.html,.css,.py,.csv,.xml,.pdf,text/*,application/pdf"
        />
        <input
          type="file"
          ref={imageInputRef}
          onChange={handleImageChange}
          className="hidden"
          accept="image/jpeg,image/png,image/gif,image/webp"
          multiple
        />

        <div className="flex w-full flex-col gap-2">
          {/* Plugin Toggles */}
          <div className="flex w-full flex-wrap gap-1.5 px-1">
            {[
              {
                key: 'fast',
                label: 'Hızlı',
                icon: 'zap',
                state: isFastMode,
                toggle: () => setIsFastMode(!isFastMode)
              },
              {
                key: 'web',
                label: 'İnternette Ara',
                icon: 'globe',
                state: isWebSearch,
                toggle: () => setIsWebSearch(!isWebSearch)
              },
              {
                key: 'img',
                label: 'Görüntü Üret',
                icon: 'image',
                state: isImageMode,
                toggle: () => setIsImageMode(!isImageMode)
              },
              {
                key: 'agent',
                label: 'Agent',
                icon: 'bot',
                state: isAgentMode,
                toggle: () => setIsAgentMode(!isAgentMode)
              },
              {
                key: 'council',
                label: 'Konsey',
                icon: 'users',
                state: isCouncilMode,
                toggle: () => setIsCouncilMode(!isCouncilMode)
              }
            ].map(({ key, label, icon, state, toggle }) => (
              <Button
                key={key}
                variant="ghost"
                size="sm"
                onClick={toggle}
                className={`touch-target min-h-9 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  state
                    ? 'bg-brand text-white shadow-sm shadow-brand/20'
                    : 'bg-white/[0.05] text-secondary hover:bg-brand/[0.1] hover:text-white'
                }`}
              >
                <Icon type={icon as IconType} size="xxs" className="mr-1.5" />
                {label}
              </Button>
            ))}
          </div>

          <div className="flex w-full items-end gap-2">
            <div className="mb-1 flex flex-col gap-1">
              <Button
                onClick={() => fileInputRef.current?.click()}
                size="icon"
                variant="ghost"
                className="touch-target rounded-xl text-muted hover:bg-brand/[0.1] hover:text-brand"
              >
                <Icon type="paperclip" size="sm" />
              </Button>
              <Button
                onClick={() => imageInputRef.current?.click()}
                size="icon"
                variant="ghost"
                className="touch-target rounded-xl text-muted hover:bg-brand/[0.1] hover:text-brand"
              >
                <Icon type="image" size="sm" />
              </Button>
            </div>

            <TextArea
              placeholder="Nasıl yardımcı olabilirim?"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.nativeEvent.isComposing &&
                  !e.shiftKey &&
                  !isStreaming
                ) {
                  e.preventDefault()
                  handleSubmit()
                }
              }}
              onPaste={handlePaste}
              className="min-h-11 w-full rounded-2xl border-white/[0.1] bg-background/70 px-4 text-base text-white shadow-inner shadow-black/10 focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
              disabled={isStreaming}
              ref={chatInputRef}
            />

            <div className="mb-1 flex shrink-0 gap-1">
              {/* Voice Controls (STT mic + TTS speaker) */}
              <VoiceControls
                onTranscript={(text) =>
                  setInputMessage((prev) => (prev ? `${prev} ${text}` : text))
                }
                textToSpeak={lastAssistantMessage?.content}
                isStreaming={isStreaming}
                onAutoSubmit={handleSubmit}
              />

              {/* Send / Stop */}
              {isStreaming ? (
                <Button
                  onClick={cancelStream}
                  size="icon"
                  variant="outline"
                  className="touch-target h-11 w-11 rounded-xl border-red-400/40 p-0 text-red-300 hover:bg-red-400/10"
                  title="Yanıtı durdur"
                >
                  <Icon type="x" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={
                    (!inputMessage.trim() &&
                      attachedFiles.length === 0 &&
                      attachedImages.length === 0) ||
                    isStreaming
                  }
                  size="icon"
                  className="touch-target h-11 w-11 rounded-xl bg-brand p-0 text-white shadow-lg shadow-brand/20 hover:bg-brand/90"
                >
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
