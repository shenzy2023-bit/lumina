'use client'

import { useEffect, useState } from 'react'
import { Check, PenLine, ScanSearch, Sparkles } from 'lucide-react'

interface Props {
  statusMessage?: string
}

const THINKING_PHASES = [
  {
    label: 'İsteği inceliyor',
    description: 'Sorunuzun bağlamını ve önceliklerini düzenliyor.',
    icon: ScanSearch
  },
  {
    label: 'Yanıtı yapılandırıyor',
    description: 'En anlaşılır ve faydalı yaklaşımı oluşturuyor.',
    icon: Sparkles
  },
  {
    label: 'Son dokunuşları yapıyor',
    description:
      'Yanıtı göndermeden önce netlik ve tutarlılığı kontrol ediyor.',
    icon: PenLine
  }
]

const AgentThinkingLoader = ({ statusMessage }: Props) => {
  const [phaseIndex, setPhaseIndex] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPhaseIndex((current) => (current + 1) % THINKING_PHASES.length)
    }, 1800)

    return () => window.clearInterval(timer)
  }, [])

  const phase = THINKING_PHASES[phaseIndex]
  const PhaseIcon = phase.icon

  return (
    <div
      className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-brand/20 bg-gradient-to-br from-brand/[0.11] via-surface/80 to-white/[0.025] p-4 shadow-lg shadow-brand/[0.06] sm:p-5"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div
        className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-brand/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden bg-white/[0.06]"
        aria-hidden="true"
      >
        <div className="thinking-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-brand to-transparent" />
      </div>

      <div className="relative flex items-start gap-3">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand/15 text-brand">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          <span
            className="absolute inset-0 animate-ping rounded-xl border border-brand/20"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold tracking-tight text-white">
              Lumina düşünüyor
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-brand/90">
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"
                aria-hidden="true"
              />
              İşliyor
            </span>
          </div>

          <div
            className="mt-3 flex items-center gap-2.5 text-sm text-secondary transition-all duration-300"
            key={phase.label}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-brand">
              <PhaseIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 truncate font-medium text-white/90">
              {phase.label}
            </span>
            <span
              className="flex shrink-0 items-center gap-1"
              aria-hidden="true"
            >
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60 [animation-delay:-0.3s] [animation-duration:0.9s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60 [animation-delay:-0.15s] [animation-duration:0.9s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand/60 [animation-duration:0.9s]" />
            </span>
          </div>

          <p className="mt-2 text-xs leading-5 text-muted">
            {statusMessage || phase.description}
          </p>

          <div className="mt-4 flex items-center gap-2" aria-hidden="true">
            {THINKING_PHASES.map((item, index) => (
              <span
                key={item.label}
                className={`h-1.5 rounded-full transition-all duration-500 ${
                  index === phaseIndex
                    ? 'w-10 bg-brand shadow-[0_0_12px_rgba(255,64,23,0.55)]'
                    : index < phaseIndex
                      ? 'w-5 bg-brand/60'
                      : 'w-5 bg-white/10'
                }`}
              />
            ))}
            <span className="ml-auto flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] text-muted">
              <Check className="h-3 w-3 text-brand/80" />
              Hazırlanıyor
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AgentThinkingLoader
