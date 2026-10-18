'use client'

import { useEffect, useState } from 'react'
import { History, X } from 'lucide-react'
import { fetchAgentRuns, type AgentRunSummary } from '@/lib/luminauto'

export default function AgentRunsPanel({
  open,
  onClose,
  authHeaders = {}
}: {
  open: boolean
  onClose: () => void
  authHeaders?: Record<string, string>
}) {
  const [runs, setRuns] = useState<AgentRunSummary[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    fetchAgentRuns(authHeaders)
      .then(setRuns)
      .finally(() => setLoading(false))
  }, [open, authHeaders])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 font-dmmono"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-primary/20 bg-background p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" />
            <span className="text-sm font-bold uppercase tracking-wider text-primary">
              Luminauto Geçmişi
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-primary transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {loading && <p className="text-xs text-muted-foreground">Yükleniyor...</p>}
        {!loading && runs.length === 0 && (
          <p className="text-xs text-muted-foreground">Kayıtlı çalışma yok.</p>
        )}
        <ul className="max-h-80 space-y-2 overflow-auto">
          {runs.map((run) => (
            <li
              key={run.id}
              className="rounded-lg border border-primary/10 bg-accent/30 px-3 py-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="truncate text-secondary font-medium">
                  {run.goal || '(hedef yok)'}
                </span>
                <span className="ml-2 shrink-0 rounded-full border border-primary/20 px-2 py-0.5 text-[10px] text-muted-foreground">
                  {run.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{run.model}</span>
                {run.started_at && <span>{new Date(run.started_at).toLocaleString()}</span>}
              </div>
              {run.answer && (
                <p className="mt-1.5 line-clamp-2 text-[11px] text-secondary/80">
                  {run.answer}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
