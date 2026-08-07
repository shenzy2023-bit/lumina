'use client'

import * as React from 'react'
import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '@/store'
import { useQueryState } from 'nuqs'
import Icon from '@/components/ui/icon'
import useChatActions from '@/hooks/useChatActions'
import { Search, ChevronDown, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

const formatModelName = (name: string) => {
  if (!name) return ''
  return name.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function EntitySelector({ isSecond = false }: { isSecond?: boolean }) {
  const { mode, agents, teams, setMessages, setSelectedModel, selectedModel, setSelectedModel2, selectedModel2 } = useStore()

  const { focusChatInput } = useChatActions()
  const [agentId, setAgentId] = useQueryState('agent', {
    parse: (value) => value || undefined,
    history: 'push'
  })
  const [teamId, setTeamId] = useQueryState('team', {
    parse: (value) => value || undefined,
    history: 'push'
  })
  const [, setSessionId] = useQueryState('session')

  const currentEntities = mode === 'team' ? teams : agents
  const currentValue = isSecond ? selectedModel2 : selectedModel
  const placeholder = mode === 'team' ? 'Select Team' : (isSecond ? 'Select Second Model' : 'Select Agent')

  const [searchQuery, setSearchQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [coords, setCoords] = useState({ top: 0, left: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  
  const filteredEntities = currentEntities.filter((entity) =>
    (entity.name ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  )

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
        !(document.getElementById('portal-dropdown')?.contains(target))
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
      setCoords({ top: rect.bottom + 4 + window.scrollY, left: rect.left + window.scrollX })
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

  // Keep this as an element, not an inner React component. An inner component gets
  // a new identity on every keystroke and React remounts the search input.
  const dropdownMenu = (
    <div 
      id="portal-dropdown"
      className="fixed z-[9999] flex w-[350px] flex-col overflow-hidden rounded-md border border-[#2d2d30] bg-[#1e1e1e] shadow-xl" 
      style={{ 
        top: coords.top, 
        left: coords.left,
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", 
        letterSpacing: "-0.2px" 
      }}
    >
      <div className="relative flex items-center border-b border-[#2d2d30] bg-[#1e1e1e] px-2.5 py-2">
        <svg className="absolute left-[18px] text-[#858585] pointer-events-none" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input 
          type="text" 
          placeholder="Model ara..." 
          autoComplete="off"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full rounded-[6px] border border-[#3c3c3c] bg-[#252526] py-[7px] pl-[32px] pr-[10px] text-[13px] text-[#e1e1e1] outline-none transition-all duration-200 placeholder:text-[#767676] focus:border-[#007acc] focus:bg-[#2a2a2d] focus:shadow-[0_0_0_2px_rgba(0,122,204,0.25)]"
        />
      </div>

      <div id="portal-dropdown-scroll" className="flex max-h-[50vh] flex-col overflow-y-auto py-1">
        {filteredEntities.length === 0 && (
          <div className="p-4 text-center text-xs text-[#858585]">No models found</div>
        )}
        {filteredEntities.map((entity, index) => (
          <div
            key={`${entity.id}-${index}`}
            onClick={() => handleOnValueChange(entity.id)}
            className={cn(
              "mx-1 flex cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-[#2a2d2e] hover:text-[#e1e1e1]",
              currentValue === entity.id ? "bg-[#37373d] text-white" : "text-[#cccccc]"
            )}
          >
            <div className="flex items-center gap-2.5 overflow-hidden">
              <Icon type={'user'} size="xs" />
              <span className="truncate">{formatModelName(entity.name ?? entity.id)}</span>
            </div>
            {currentValue === entity.id && <Check className="h-4 w-4 shrink-0 text-[#007acc]" />}
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        onClick={toggleDropdown}
        className="flex h-9 w-full items-center justify-between rounded-xl border border-primary/15 bg-primaryAccent px-3 text-xs font-medium uppercase text-primary outline-none focus:ring-1 focus:ring-primary/20"
      >
        <span className="truncate">{selectedEntity ? formatModelName(selectedEntity.name ?? selectedEntity.id) : placeholder}</span>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(dropdownMenu, document.body)}
    </div>
  )
}
