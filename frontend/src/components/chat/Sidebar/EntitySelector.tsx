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
      'gemini-3.8-flash',
      '3.8-flash',
      'gemini-2.5-flash',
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
        icon: <Brain className="h-4 w-4 text-purple-500" />,
        bg: 'bg-purple-500/10',
        border: 'border-purple-500/20'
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
      className="fixed z-[9999] flex w-[350px] flex-col overflow-hidden rounded-xl border border-[#2d2d30] bg-[#1e1e1e]/95 shadow-2xl backdrop-blur-xl transition-all duration-300"
      style={{
        top: coords.top,
        left: coords.left,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        letterSpacing: '-0.2px'
      }}
    >
      {!showAll && mode !== 'team' && smartDefaults.length > 0 ? (
        <div className="flex flex-col gap-1.5 p-2">
          <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-[#858585]">
            Önerilen Modeller
          </div>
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
                    ? `bg-[#2a2d2e] ${category?.border} shadow-[0_0_10px_rgba(0,0,0,0.1)]`
                    : 'border-transparent hover:border-[#3c3c3c] hover:bg-[#252526]'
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
                          : 'text-[#e1e1e1] group-hover:text-white'
                      )}
                    >
                      {category?.title ||
                        formatModelName(entity.name ?? entity.id)}
                    </span>
                  </div>
                  {category && (
                    <span className="mt-0.5 text-[11px] text-[#858585]">
                      {category.desc}
                    </span>
                  )}
                  <span className="mt-0.5 truncate text-[10px] text-[#5c5c5c]">
                    ({formatModelName(entity.name ?? entity.id)})
                  </span>
                </div>
                {isSelected && (
                  <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#007acc]" />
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
              className="flex w-full items-center justify-between rounded-lg border border-[#3c3c3c] bg-[#252526] px-3 py-2.5 text-[12px] font-medium text-[#cccccc] transition-colors hover:bg-[#2a2d2e] hover:text-white"
            >
              <span>Tüm Modelleri Gör</span>
              <ChevronRight className="h-4 w-4 opacity-70" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="relative flex items-center border-b border-[#2d2d30] bg-[#1e1e1e] px-2.5 py-2">
            <Search className="pointer-events-none absolute left-[18px] h-4 w-4 text-[#858585]" />
            <input
              type="text"
              placeholder={
                mode === 'team' ? 'Takım ara...' : 'Tüm modellerde ara...'
              }
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-[6px] border border-[#3c3c3c] bg-[#252526] py-[7px] pl-[32px] pr-[10px] text-[13px] text-[#e1e1e1] outline-none transition-all duration-200 placeholder:text-[#767676] focus:border-[#007acc] focus:bg-[#2a2a2d] focus:shadow-[0_0_0_2px_rgba(0,122,204,0.25)]"
            />
          </div>

          <div
            id="portal-dropdown-scroll"
            className="flex max-h-[50vh] flex-col overflow-y-auto py-1"
          >
            {filteredEntities.length === 0 && (
              <div className="p-4 text-center text-[12px] text-[#858585]">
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
                      'mx-1 flex cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-[#2a2d2e] hover:text-[#e1e1e1]',
                      currentValue === entity.id
                        ? 'bg-[#37373d] text-white'
                        : 'text-[#cccccc]'
                    )}
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <Icon type={'user'} size="xs" />
                      <span className="truncate">
                        {formatModelName(entity.name ?? entity.id)}
                      </span>
                    </div>
                    {currentValue === entity.id && (
                      <Check className="h-4 w-4 shrink-0 text-[#007acc]" />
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
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#858585]">
                    {provider}
                  </div>
                  {entities.map((entity, index) => (
                    <div
                      key={`${entity.id}-${index}`}
                      onClick={() => handleOnValueChange(entity.id)}
                      className={cn(
                        'mx-1 flex cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-[#2a2d2e] hover:text-[#e1e1e1]',
                        currentValue === entity.id
                          ? 'bg-[#37373d] text-white'
                          : 'text-[#cccccc]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 overflow-hidden pl-2">
                        <span className="truncate">
                          {formatModelName(entity.name ?? entity.id)}
                        </span>
                      </div>
                      {currentValue === entity.id && (
                        <Check className="h-4 w-4 shrink-0 text-[#007acc]" />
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
        className="flex h-9 w-full items-center justify-between rounded-xl border border-primary/15 bg-primaryAccent px-3 text-xs font-medium uppercase text-primary outline-none focus:ring-1 focus:ring-primary/20"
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
