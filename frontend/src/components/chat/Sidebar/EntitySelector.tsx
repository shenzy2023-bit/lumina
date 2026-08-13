'use client'

import * as React from 'react'
import { useState, useRef, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '@/store'
import { useQueryState } from 'nuqs'
import Icon from '@/components/ui/icon'
import useChatActions from '@/hooks/useChatActions'
import {
  Search,
  ChevronDown,
  Check,
  Zap,
  Brain,
  Scale,
  ChevronRight
} from 'lucide-react'
import { cn } from '@/lib/utils'

const formatModelName = (name: string) => {
  if (!name) return ''
  return name.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function EntitySelector({ isSecond = false }: { isSecond?: boolean }) {
  const {
    mode,
    agents,
    teams,
    setMessages,
    setSelectedModel,
    selectedModel,
    setSelectedModel2,
    selectedModel2
  } = useStore()

  const { focusChatInput } = useChatActions()
  const [, setAgentId] = useQueryState('agent', {
    parse: (value) => value || undefined,
    history: 'push'
  })
  const [, setTeamId] = useQueryState('team', {
    parse: (value) => value || undefined,
    history: 'push'
  })
  const [, setSessionId] = useQueryState('session')

  const currentEntities = mode === 'team' ? teams : agents
  const currentValue = isSecond ? selectedModel2 : selectedModel
  const placeholder =
    mode === 'team' ? 'Takım Seç' : isSecond ? 'İkinci Modeli Seç' : 'Model Seç'

  const [searchQuery, setSearchQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const containerRef = useRef<HTMLDivElement>(null)

  const filteredEntities = currentEntities.filter((entity) =>
    (entity.name ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const smartDefaults = useMemo(() => {
    if (mode === 'team')
      return currentEntities
        .slice(0, 3)
        .map((e) => ({ entity: e, category: null }))

    const findModel = (keywords: string[]) => {
      for (const k of keywords) {
        const found = currentEntities.find((e) =>
          (e.name ?? e.id).toLowerCase().includes(k)
        )
        if (found) return found
      }
      return undefined
    }

    const fast = findModel([
      'gemini-3.6-flash',
      'gemini-1.5-flash',
      'flash',
      'haiku',
      'mini',
      '8b',
      'fast'
    ])
    const smart = findModel([
      'deepseek-v4-pro',
      'deepseek',
      'gpt-4',
      'sonnet',
      'pro',
      '70b',
      'opus'
    ])
    const balanced =
      findModel(['claude-3-5', 'llama', 'gpt-4o']) ||
      findModel(['mistral', 'gemma'])

    let defaults = [fast, smart, balanced].filter(
      Boolean
    ) as typeof currentEntities

    // Eksik varsa tamamla
    for (const e of currentEntities) {
      if (defaults.length >= 3) break
      if (!defaults.includes(e)) defaults.push(e)
    }

    // Çiftleri temizle
    defaults = Array.from(new Set(defaults)).slice(0, 3)

    const categories = [
      {
        id: 'fast',
        title: 'Hızlı & Pratik',
        desc: 'Günlük görevler ve hızlı yanıt',
        icon: <Zap className="h-4 w-4 text-amber-500" />,
        bg: 'bg-amber-500/10',
        border: 'border-amber-500/20'
      },
      {
        id: 'smart',
        title: 'Akıllı & Derin',
        desc: 'Karmaşık mantık ve analiz',
        icon: <Brain className="h-4 w-4 text-brand" />,
        bg: 'bg-brand/10',
        border: 'border-brand/20'
      },
      {
        id: 'balanced',
        title: 'Dengeli & Stabil',
        desc: 'Optimum hız ve performans',
        icon: <Scale className="h-4 w-4 text-emerald-500" />,
        bg: 'bg-emerald-500/10',
        border: 'border-emerald-500/20'
      }
    ]

    return defaults.map((entity, i) => ({
      entity,
      category: categories[i] || categories[2]
    }))
  }, [currentEntities, mode])

  useEffect(() => {
    if (!isSecond && currentValue && currentEntities.length > 0) {
      const entity = currentEntities.find((item) => item.id === currentValue)
      if (entity) {
        if (mode === 'team') {
          setTeamId(entity.id)
        } else {
          setAgentId(entity.id)
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentValue, currentEntities, mode])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !document.getElementById('portal-dropdown')?.contains(target)
      ) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)

    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement
      if (target?.id === 'portal-dropdown-scroll') return
      setIsOpen(false)
    }
    window.addEventListener('scroll', handleScroll, true)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [])

  const handleOnValueChange = (value: string) => {
    const newValue = value === currentValue ? null : value
    const selectedEntity = currentEntities.find((item) => item.id === newValue)

    if (isSecond) {
      setSelectedModel2(selectedEntity?.id || '')
    } else {
      setSelectedModel(selectedEntity?.id || '')
      if (mode === 'team') {
        setTeamId(newValue)
        setAgentId(null)
      } else {
        setAgentId(newValue)
        setTeamId(null)
      }
      setSessionId(null)
    }

    setMessages([])
    setIsOpen(false)

    if (selectedEntity?.id) {
      focusChatInput()
    }
  }

  const toggleDropdown = () => {
    if (!isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      setCoords({
        top: rect.bottom + 8 + window.scrollY,
        left: rect.left + window.scrollX
      })
      setShowAll(false)
      setSearchQuery('')
    }
    setIsOpen(!isOpen)
  }

  const selectedEntity = currentEntities.find((e) => e.id === currentValue)

  if (currentEntities.length === 0) {
    return (
      <div className="flex h-9 w-full items-center justify-between rounded-xl border border-primary/15 bg-primaryAccent px-3 text-xs font-medium uppercase opacity-50">
        <span className="truncate">{`No ${mode}s Available`}</span>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </div>
    )
  }

  const dropdownMenu = (
    <div
      id="portal-dropdown"
      className="bg-surface/98 fixed z-[9999] flex w-[min(350px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/[0.12] shadow-2xl shadow-black/40 backdrop-blur-xl transition-all duration-200"
      style={{
        top: coords.top,
        left: coords.left,
        fontFamily: 'var(--font-geist-sans)',
        letterSpacing: '-0.1px'
      }}
    >
      {!showAll && mode !== 'team' && smartDefaults.length > 0 ? (
        <div className="flex flex-col gap-1.5 p-2">
          <div className="lumina-label px-2 pb-1 pt-2">Önerilen Modeller</div>
          {smartDefaults.map(({ entity, category }, index) => {
            if (!entity) return null
            const isSelected = currentValue === entity.id
            return (
              <div
                key={`smart-${entity.id}-${index}`}
                onClick={() => handleOnValueChange(entity.id)}
                className={cn(
                  'group relative flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-all duration-200',
                  isSelected
                    ? `bg-white/[0.06] ${category?.border} shadow-lg shadow-black/10`
                    : 'border-transparent hover:border-white/[0.1] hover:bg-white/[0.045]'
                )}
              >
                {category && (
                  <div
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                      category.bg
                    )}
                  >
                    {category.icon}
                  </div>
                )}
                <div className="flex flex-col overflow-hidden">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'text-[13px] font-semibold',
                        isSelected
                          ? 'text-white'
                          : 'text-secondary group-hover:text-white'
                      )}
                    >
                      {category?.title ||
                        formatModelName(entity.name ?? entity.id)}
                    </span>
                  </div>
                  {category && (
                    <span className="mt-0.5 text-[11px] text-muted">
                      {category.desc}
                    </span>
                  )}
                  <span className="text-subtle mt-0.5 truncate text-[10px]">
                    ({formatModelName(entity.name ?? entity.id)})
                  </span>
                </div>
                {isSelected && (
                  <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" />
                )}
              </div>
            )
          })}

          <div className="mt-1 px-1 pb-1">
            <button
              onClick={(e) => {
                e.stopPropagation()
                setShowAll(true)
              }}
              className="flex w-full items-center justify-between rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2.5 text-[12px] font-medium text-secondary transition-colors hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
            >
              <span>Tüm Modelleri Gör</span>
              <ChevronRight className="h-4 w-4 opacity-70" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-surface relative flex items-center border-b border-white/[0.08] px-2.5 py-2">
            <Search className="pointer-events-none absolute left-[18px] h-4 w-4 text-muted" />
            <input
              type="text"
              placeholder={
                mode === 'team' ? 'Takım ara...' : 'Tüm modellerde ara...'
              }
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/[0.1] bg-background/80 py-2 pl-9 pr-3 text-[13px] text-white outline-none transition-all duration-200 placeholder:text-muted focus:border-brand/60 focus:bg-background focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div
            id="portal-dropdown-scroll"
            className="flex max-h-[50vh] flex-col overflow-y-auto py-1"
          >
            {filteredEntities.length === 0 && (
              <div className="p-5 text-center text-[12px] text-muted">
                Sonuç bulunamadı
              </div>
            )}
            {(() => {
              if (mode === 'team' || filteredEntities.length === 0) {
                return filteredEntities.map((entity, index) => (
                  <div
                    key={`${entity.id}-${index}`}
                    onClick={() => handleOnValueChange(entity.id)}
                    className={cn(
                      'mx-1 flex min-h-10 cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors hover:bg-white/[0.06] hover:text-white',
                      currentValue === entity.id
                        ? 'bg-brand/[0.12] text-white'
                        : 'text-secondary'
                    )}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <Icon type={'user'} size="xs" />
                      <span className="truncate">
                        {formatModelName(entity.name ?? entity.id)}
                      </span>
                    </div>
                    {currentValue === entity.id && (
                      <Check className="h-4 w-4 shrink-0 text-brand" />
                    )}
                  </div>
                ))
              }

              const grouped: Record<string, typeof filteredEntities> = {}
              filteredEntities.forEach((e) => {
                const entityObj = e as unknown as Record<string, unknown>
                const model = entityObj.model as
                  | Record<string, unknown>
                  | undefined
                const provider = (model?.provider as string) || 'Other'
                if (!grouped[provider]) grouped[provider] = []
                grouped[provider].push(e)
              })

              return Object.entries(grouped).map(([provider, entities]) => (
                <div key={provider} className="mb-1">
                  <div className="lumina-label px-3 py-1">{provider}</div>
                  {entities.map((entity, index) => (
                    <div
                      key={`${entity.id}-${index}`}
                      onClick={() => handleOnValueChange(entity.id)}
                      className={cn(
                        'mx-1 flex min-h-10 cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors hover:bg-white/[0.06] hover:text-white',
                        currentValue === entity.id
                          ? 'bg-brand/[0.12] text-white'
                          : 'text-secondary'
                      )}
                    >
                      <div className="flex items-center gap-2.5 overflow-hidden pl-2">
                        <span className="truncate">
                          {formatModelName(entity.name ?? entity.id)}
                        </span>
                      </div>
                      {currentValue === entity.id && (
                        <Check className="h-4 w-4 shrink-0 text-brand" />
                      )}
                    </div>
                  ))}
                </div>
              ))
            })()}
          </div>
        </>
      )}
    </div>
  )

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        onClick={toggleDropdown}
        className="touch-target bg-surface/80 flex h-11 w-full items-center justify-between rounded-xl border border-white/[0.1] px-3 text-xs font-medium uppercase text-secondary outline-none transition-colors hover:border-brand/30 hover:text-white focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
      >
        <span className="truncate">
          {selectedEntity
            ? formatModelName(selectedEntity.name ?? selectedEntity.id)
            : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(dropdownMenu, document.body)}
    </div>
  )
}
