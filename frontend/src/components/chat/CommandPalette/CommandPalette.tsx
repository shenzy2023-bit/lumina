'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useStore } from '@/store'
import useChatActions from '@/hooks/useChatActions'
import useSessionLoader from '@/hooks/useSessionLoader'
import { useQueryState } from 'nuqs'
import {
  Search,
  MessageSquare,
  Bot,
  Plus,
  Split,
  Globe,
  Users,
  ShieldCheck,
  Command,
  ArrowRight,
  BookOpen
} from 'lucide-react'

export const CommandPalette = () => {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const router = useRouter()
  const {
    sessionsData,
    agents,
    setSelectedModel,
    isCompareMode,
    setIsCompareMode,
    isWebSearch,
    setIsWebSearch,
    isAgentMode,
    setIsAgentMode,
    isDeepResearch,
    setIsDeepResearch,
    isCouncilMode,
    setIsCouncilMode,
    mode
  } = useStore()

  const { clearChat, focusChatInput } = useChatActions()
  const { getSession } = useSessionLoader()
  const [agentId] = useQueryState('agent')
  const [teamId] = useQueryState('team')
  const [dbId] = useQueryState('db_id')
  const [, setSessionId] = useQueryState('session')

  // Listen for Ctrl+K or Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setSelectedIndex(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isOpen])

  const actions = useMemo(() => {
    const actList = [
      {
        id: 'new-chat',
        category: 'Eylemler',
        title: 'Yeni Sohbet Başlat',
        subtitle: 'Sohbeti temizle ve yeni bir oturum aç',
        icon: <Plus className="h-4 w-4 text-emerald-400" />,
        run: () => {
          clearChat()
          setSessionId(null)
          focusChatInput()
        }
      },
      {
        id: 'toggle-compare',
        category: 'Eylemler',
        title: isCompareMode ? 'Karşılaştırma Modunu Kapat' : 'Model Karşılaştırma Modu (Compare)',
        subtitle: 'İki modeli yan yana yarıştır',
        icon: <Split className="h-4 w-4 text-blue-400" />,
        run: () => setIsCompareMode(!isCompareMode)
      },
      {
        id: 'toggle-web',
        category: 'Eylemler',
        title: isWebSearch ? 'Web Aramasını Kapat' : 'Canlı Web Araştırması (Web Search)',
        subtitle: 'Güncel internet bilgileriyle yanıt al',
        icon: <Globe className="h-4 w-4 text-cyan-400" />,
        run: () => setIsWebSearch(!isWebSearch)
      },
      {
        id: 'toggle-agent',
        category: 'Eylemler',
        title: isAgentMode ? 'Ajan Modunu Kapat' : 'Otonom Ajan Modu (Agent Mode)',
        subtitle: 'Çok adımlı otonom araç çalıştırma',
        icon: <Bot className="h-4 w-4 text-purple-400" />,
        run: () => setIsAgentMode(!isAgentMode)
      },
      {
        id: 'toggle-council',
        category: 'Eylemler',
        title: isCouncilMode ? 'Konsey Modunu Kapat' : 'Yapay Zeka Konseyi (Council Mode)',
        subtitle: 'Farklı uzman modellerin ortak kararı',
        icon: <Users className="h-4 w-4 text-amber-400" />,
        run: () => setIsCouncilMode(!isCouncilMode)
      },
      {
        id: 'toggle-deep-research',
        category: 'Eylemler',
        title: isDeepResearch ? 'Derin Araştırmayı Kapat' : 'Otonom Derin Araştırmacı (Deep Research)',
        subtitle: 'İnternetteki web ve PDF dökümanlarını tarayıp özet & insanlaştırılmış dosya üretir',
        icon: <BookOpen className="h-4 w-4 text-emerald-400" />,
        run: () => setIsDeepResearch(!isDeepResearch)
      }
    ]

    // Admin option if unlocked
    if (typeof window !== 'undefined' && localStorage.getItem('lumina_admin_key')) {
      actList.push({
        id: 'admin-panel',
        category: 'Eylemler',
        title: 'Yönetici Paneli (Admin)',
        subtitle: 'Sistem metrikleri, API anahtarları ve performans',
        icon: <ShieldCheck className="h-4 w-4 text-red-400" />,
        run: () => router.push('/admin')
      })
    }

    return actList
  }, [
    clearChat,
    setSessionId,
    focusChatInput,
    isCompareMode,
    setIsCompareMode,
    isWebSearch,
    setIsWebSearch,
    isAgentMode,
    setIsAgentMode,
    isDeepResearch,
    setIsDeepResearch,
    isCouncilMode,
    setIsCouncilMode,
    router
  ])

  // Filtered items
  const filteredItems = useMemo(() => {
    const q = query.toLowerCase().trim()

    // 1. Filtered Actions
    const matchingActions = actions
      .filter(
        (a) =>
          !q ||
          a.title.toLowerCase().includes(q) ||
          a.subtitle.toLowerCase().includes(q)
      )
      .map((a) => ({
        ...a,
        type: 'action' as const
      }))

    // 2. Filtered Sessions
    const matchingSessions = (sessionsData || [])
      .filter((s) => !q || s.session_name?.toLowerCase().includes(q))
      .slice(0, 8)
      .map((s) => ({
        id: `session-${s.session_id}`,
        category: 'Sohbet Geçmişi',
        title: s.session_name || 'İsimsiz Sohbet',
        subtitle: 'Sohbeti yükle',
        icon: <MessageSquare className="h-4 w-4 text-primary" />,
        type: 'session' as const,
        run: async () => {
          if (agentId || teamId || dbId) {
            await getSession(
              {
                entityType: mode,
                agentId,
                teamId,
                dbId: dbId ?? ''
              },
              s.session_id
            )
            setSessionId(s.session_id)
          }
        }
      }))

    // 3. Filtered Models
    const matchingModels = (agents || [])
      .filter(
        (m) =>
          !q ||
          m.name?.toLowerCase().includes(q) ||
          m.model?.name?.toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map((m) => ({
        id: `model-${m.model?.name || m.name}`,
        category: 'Modeller',
        title: m.name || m.model?.name || 'Model',
        subtitle: `Varsayılan modele geç: ${m.model?.name || m.name}`,
        icon: <Bot className="h-4 w-4 text-violet-400" />,
        type: 'model' as const,
        run: () => {
          setSelectedModel(m.model?.name || m.name || null)
        }
      }))

    return [...matchingActions, ...matchingSessions, ...matchingModels]
  }, [
    query,
    actions,
    sessionsData,
    agents,
    agentId,
    teamId,
    dbId,
    mode,
    getSession,
    setSessionId,
    setSelectedModel
  ])

  // Clamp selection
  useEffect(() => {
    if (selectedIndex >= filteredItems.length) {
      setSelectedIndex(Math.max(0, filteredItems.length - 1))
    }
  }, [filteredItems, selectedIndex])

  const handleSelect = (index: number) => {
    const item = filteredItems[index]
    if (item) {
      item.run()
      setIsOpen(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      handleSelect(selectedIndex)
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20 backdrop-blur-sm animate-in fade-in-0"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border/80 bg-background/95 shadow-2xl backdrop-blur-xl transition-all"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search header */}
        <div className="relative flex items-center border-b border-border/60 px-4 py-3">
          <Search className="mr-3 h-4 w-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Komut ara, sohbetlere geç veya model seç..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground text-foreground"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="max-h-[380px] overflow-y-auto p-2 scrollbar-thin scrollbar-thumb-muted"
        >
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Eşleşen sonuç bulunamadı.
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const isSelected = index === selectedIndex
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelect(index)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-primary/15 text-primary border border-primary/20'
                      : 'hover:bg-muted/60 text-foreground'
                  }`}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/80 border border-border/40">
                      {item.icon}
                    </div>
                    <div className="flex flex-col overflow-hidden">
                      <span className="truncate font-medium">{item.title}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-mono">
                      {item.category}
                    </span>
                    {isSelected && (
                      <ArrowRight className="h-3.5 w-3.5 text-primary" />
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-border bg-background px-1 py-0.5 text-[10px]">↑↓</kbd> Gezin
            </span>
            <span>
              <kbd className="rounded border border-border bg-background px-1 py-0.5 text-[10px]">↵</kbd> Seç
            </span>
          </div>
          <div className="flex items-center gap-1 font-mono text-[10px]">
            <Command className="h-3 w-3" /> + K ile her zaman açık
          </div>
        </div>
      </div>
    </div>
  )
}

export default CommandPalette
