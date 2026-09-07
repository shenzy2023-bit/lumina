'use client'

/* eslint-disable @next/next/no-img-element -- Yerel data URL önizlemeleri Next Image tarafından optimize edilemez. */
import React, { useState } from 'react'
import { toast } from 'sonner'
import { TextArea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'
import useAIChatStreamHandler from '@/hooks/useAIStreamHandler'
import Icon from '@/components/ui/icon'
import type { IconType } from '@/components/ui/icon/types'
import VoiceControls from './VoiceControls'
import { Sparkles, Undo2, Loader2 } from 'lucide-react'

const SLASH_COMMANDS = [
  {
    cmd: '/ozetle',
    label: 'Özet Çıkar',
    desc: 'Metni en kritik noktalarıyla kısa ve net özetler',
    promptPrefix: 'Lütfen yukarıdaki veya verilen konuyu en can alıcı 3 madde halinde özetle:\n'
  },
  {
    cmd: '/kod-analiz',
    label: 'Kodu İncele & İyileştir',
    desc: 'Temiz kod, mimari ve güvenlik analizi yapıp refactor önerir',
    promptPrefix: 'Aşağıdaki kodu mimari, performans ve temiz kod prensiplerine göre incele ve iyileştirilmiş halini sun:\n'
  },
  {
    cmd: '/test-yaz',
    label: 'Birim Testleri Yaz',
    desc: 'Kod için uç durumları (edge cases) kapsayan testler yazar',
    promptPrefix: 'Aşağıdaki kod için uç durumları (edge cases) da kapsayan birim testleri (unit tests) yaz:\n'
  },
  {
    cmd: '/hata-bul',
    label: 'Hata & Açık Tespiti',
    desc: 'Mantık hatalarını, bellek ve güvenlik açıklarını listeler',
    promptPrefix: 'Aşağıdaki kod veya sistemdeki olası mantık hatalarını, bellek sızıntılarını ve güvenlik açıklarını açıkla:\n'
  },
  {
    cmd: '/cevir',
    label: 'Doğal Türkçe Çeviri',
    desc: 'Teknik dili koruyarak profesyonelce çevirir',
    promptPrefix: 'Aşağıdaki metni akıcı, doğal ve profesyonel bir Türkçeye çevir:\n'
  },
  {
    cmd: '/plan',
    label: 'Eylem Planı Hazırla',
    desc: 'Hedefi uygulanabilir adımlara ve takvime böler',
    promptPrefix: 'Bu hedef için somut süreler, öncelikler ve sonraki adımları içeren uygulanabilir bir eylem planı çıkar:\n'
  },
  {
    cmd: '/research',
    label: 'Otonom Derin Araştırma (Deep Research)',
    desc: 'Web ve PDF dökümanlarını tarayıp özet ve insanlaştırılmış dosya üretir',
    promptPrefix: 'Aşağıdaki konuyu web ve PDF dökümanları üzerinden derinlemesine araştırıp Yönetici Özet Dosyası hazırla:\n'
  },
  {
    cmd: '/derin-arastirma',
    label: 'Derin Araştırma & PDF Analizi',
    desc: 'Tüm internetteki PDF ve makaleleri tarayarak kapsamlı dosya oluşturur',
    promptPrefix: 'Aşağıdaki konuyu tüm web ve PDF dökümanlarını tarayarak derinlemesine araştır:\n'
  }
]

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
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0)
  const [isEnhancing, setIsEnhancing] = useState(false)
  const [undoPrompt, setUndoPrompt] = useState<string | null>(null)

  const handleEnhancePrompt = async () => {
    const trimmed = inputMessage.trim()
    if (!trimmed || isEnhancing || useStore.getState().isStreaming) return
    setIsEnhancing(true)
    try {
      const res = await fetch('/api/prompt/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: trimmed })
      })
      if (!res.ok) throw new Error('İyileştirme başarısız oldu')
      const data = await res.json()
      if (data.enhanced_prompt) {
        setUndoPrompt(trimmed)
        setInputMessage(data.enhanced_prompt)
        toast.success('İstem yapay zeka ile zenginleştirildi! ✨', {
          action: {
            label: 'Geri Al',
            onClick: () => {
              setInputMessage(trimmed)
              setUndoPrompt(null)
            }
          }
        })
      }
    } catch {
      toast.error('İstem iyileştirilemedi.')
    } finally {
      setIsEnhancing(false)
    }
  }

  const isSlashMenuOpen = inputMessage.startsWith('/') && !inputMessage.includes(' ') && !useStore.getState().isStreaming
  const filteredCommands = isSlashMenuOpen
    ? SLASH_COMMANDS.filter((c) =>
        c.cmd.toLowerCase().includes(inputMessage.toLowerCase())
      )
    : []

  const applySlashCommand = (cmd: (typeof SLASH_COMMANDS)[0]) => {
    setInputMessage(cmd.promptPrefix)
    setTimeout(() => chatInputRef.current?.focus(), 20)
  }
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
  const isDeepResearch = useStore((state) => state.isDeepResearch)
  const setIsDeepResearch = useStore((state) => state.setIsDeepResearch)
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
                className="absolute right-0.5 top-0.5 rounded-full bg-background/80 p-0.5 hover:text-red-400"
              >
                <Icon type="x" size="xs" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex w-full items-end justify-center gap-x-2">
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
          <div className="flex w-full flex-wrap gap-2 px-4">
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
              },
              {
                key: 'deep_research',
                label: 'Derin Araştırma',
                icon: 'document',
                state: isDeepResearch,
                toggle: () => setIsDeepResearch(!isDeepResearch)
              }
            ].map(({ key, label, icon, state, toggle }) => (
              <Button
                key={key}
                variant="ghost"
                size="sm"
                onClick={toggle}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  state
                    ? 'bg-primary text-primaryAccent'
                    : 'text-muted-foreground bg-accent hover:bg-accent/80 hover:text-primary'
                }`}
              >
                <Icon type={icon as IconType} size="xxs" className="mr-1.5" />
                {label}
              </Button>
            ))}
          </div>

          {isDeepResearch && (
            <div className="mx-4 flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs text-primary shadow-sm">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                <span className="font-semibold">Derin Araştırma Modu Aktif:</span>
                <span className="text-muted-foreground text-[11px] line-clamp-1">
                  İnternetteki web siteleri ve PDF dökümanları taranıp Yönetici Özet Dosyası ve insanlaştırılmış rapor üretilecek.
                </span>
              </div>
              <button
                onClick={() => setIsDeepResearch(false)}
                className="text-[11px] font-medium text-primary/70 hover:text-primary underline ml-2 shrink-0"
              >
                Kapat
              </button>
            </div>
          )}

          {isSlashMenuOpen && filteredCommands.length > 0 && (
            <div className="absolute bottom-full mb-2 left-4 right-4 sm:left-14 sm:right-14 z-30 overflow-hidden rounded-2xl border border-primary/25 bg-background/95 p-2 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/50">
                <span>Hızlı Slash Komutları</span>
                <span className="text-[10px] text-primary font-normal">seçmek için ↵ veya tıkla</span>
              </div>
              <div className="mt-1 flex flex-col gap-1 max-h-56 overflow-y-auto">
                {filteredCommands.map((command, idx) => (
                  <button
                    key={command.cmd}
                    type="button"
                    onClick={() => applySlashCommand(command)}
                    className={`flex items-start justify-between rounded-xl px-3 py-2 text-left transition ${
                      idx === slashSelectedIndex
                        ? 'bg-primary/15 text-primary border border-primary/30'
                        : 'hover:bg-muted text-foreground'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-xs text-primary">{command.cmd}</span>
                      <span className="ml-2 text-xs font-medium text-foreground">{command.label}</span>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{command.desc}</p>
                    </div>
                    <span className="text-[10px] text-muted-foreground bg-accent px-1.5 py-0.5 rounded">Enter ↵</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex w-full items-end gap-2">
            <div className="mb-1 flex flex-col gap-1">
              <Button
                onClick={() => fileInputRef.current?.click()}
                size="icon"
                variant="ghost"
                className="text-muted-foreground rounded-xl p-2 transition-colors hover:bg-accent/50 hover:text-primary"
              >
                <Icon type="paperclip" size="sm" />
              </Button>
              <Button
                onClick={() => imageInputRef.current?.click()}
                size="icon"
                variant="ghost"
                className="text-muted-foreground rounded-xl p-2 transition-colors hover:bg-accent/50 hover:text-primary"
              >
                <Icon type="image" size="sm" />
              </Button>
            </div>

            <TextArea
              placeholder="Ask anything or type / for commands…"
              value={inputMessage}
              onChange={(e) => {
                setInputMessage(e.target.value)
                setSlashSelectedIndex(0)
              }}
              onKeyDown={(e) => {
                if (isSlashMenuOpen && filteredCommands.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setSlashSelectedIndex((prev) => (prev + 1) % filteredCommands.length)
                    return
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setSlashSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length)
                    return
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault()
                    const selected = filteredCommands[slashSelectedIndex] || filteredCommands[0]
                    applySlashCommand(selected)
                    return
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setInputMessage((prev) => prev + ' ')
                    return
                  }
                }

                if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
                  e.preventDefault()
                  handleEnhancePrompt()
                  return
                }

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
              className="w-full border border-accent bg-primaryAccent px-4 text-base text-primary focus:border-accent"
              disabled={isStreaming}
              ref={chatInputRef}
            />

            <div className="mb-1 flex items-center shrink-0 gap-1">
              {undoPrompt && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setInputMessage(undoPrompt)
                    setUndoPrompt(null)
                    toast.info('Önceki isteme geri dönüldü.')
                  }}
                  className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground"
                  title="Orijinal isteme geri dön"
                >
                  <Undo2 size={13} className="mr-1" /> Geri Al
                </Button>
              )}

              {/* Prompt Enhancer Button */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!inputMessage.trim() || isEnhancing || isStreaming}
                onClick={handleEnhancePrompt}
                className="h-9 w-9 rounded-xl text-primary hover:bg-primary/10 transition"
                title="İstemi Profesyonelleştir / Zenginleştir (Ctrl+Boşluk)"
              >
                {isEnhancing ? (
                  <Loader2 size={16} className="animate-spin text-primary" />
                ) : (
                  <Sparkles size={16} className="text-primary" />
                )}
              </Button>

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
                  className="rounded-xl border-red-500/50 p-5 text-red-400 hover:bg-red-500/10"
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
                  className="rounded-xl bg-primary p-5 text-primaryAccent"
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
