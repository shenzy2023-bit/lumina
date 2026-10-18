'use client'

import { useState } from 'react'
import type { AgentRun, AgentToolCall } from '@/types/os'
import {
  Bot,
  Wrench,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Loader2,
  Repeat2,
  ChevronDown,
  ChevronRight,
  Sparkles
} from 'lucide-react'

const STATUS_LABEL: Record<string, string> = {
  running: 'Çalışıyor',
  ok: 'Tamamlandı',
  error: 'Hata',
  denied: 'Engellendi',
  approval_required: 'Onay Gerekli',
  duplicate: 'Tekrar (atlandı)'
}

const STATUS_TONE: Record<string, string> = {
  running: 'text-sky-300 border-sky-400/30 bg-sky-400/10',
  ok: 'text-emerald-300 border-emerald-400/30 bg-emerald-400/10',
  error: 'text-red-300 border-red-400/30 bg-red-400/10',
  denied: 'text-amber-300 border-amber-400/30 bg-amber-400/10',
  approval_required: 'text-amber-300 border-amber-400/30 bg-amber-400/10',
  duplicate: 'text-violet-300 border-violet-400/30 bg-violet-400/10'
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'running') return <Loader2 className="h-3.5 w-3.5 animate-spin" />
  if (status === 'ok') return <CheckCircle2 className="h-3.5 w-3.5" />
  if (status === 'error') return <XCircle className="h-3.5 w-3.5" />
  if (status === 'denied' || status === 'approval_required') return <ShieldAlert className="h-3.5 w-3.5" />
  return <Repeat2 className="h-3.5 w-3.5" />
}

function ToolCallCard({ call }: { call: AgentToolCall }) {
  const [open, setOpen] = useState(false)
  const tone = STATUS_TONE[call.status] || STATUS_TONE.running

  return (
    <div className="rounded-lg border border-primary/15 bg-background/40">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
        <Wrench className="h-3.5 w-3.5 text-primary" />
        <span className="font-mono text-xs font-semibold text-primary">{call.tool}</span>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${tone}`}>
          <StatusIcon status={call.status} />
          {STATUS_LABEL[call.status] || call.status}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-primary/10 px-3 py-2">
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Argümanlar</p>
            <pre className="max-h-40 overflow-auto rounded bg-black/30 p-2 text-[11px] text-secondary">
              {JSON.stringify(call.args, null, 2)}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sonuç</p>
            <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded bg-black/30 p-2 text-[11px] text-secondary">
              {call.result || '—'}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}

export default function AgentTimeline({ run }: { run?: AgentRun }) {
  if (!run) return null
  const toolCallsByStep = new Map<number, AgentToolCall[]>()
  for (const call of run.toolCalls || []) {
    const list = toolCallsByStep.get(call.step) || []
    list.push(call)
    toolCallsByStep.set(call.step, list)
  }

  const totalSteps = run.maxSteps || 0
  const doneSteps = run.steps?.length || 0
  const pct = totalSteps > 0 ? Math.min(100, Math.round((doneSteps / totalSteps) * 100)) : doneSteps > 0 ? 100 : 0

  const runTone =
    run.status === 'completed' ? STATUS_TONE.ok : run.status === 'error' ? STATUS_TONE.error : STATUS_TONE.running

  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-primary/25 bg-accent/30 font-dmmono">
      <div className="flex items-center gap-2 border-b border-primary/15 bg-primary/5 px-3 py-2">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="text-xs font-bold uppercase tracking-wider text-primary">Luminauto</span>
        <span className="text-[10px] text-muted-foreground">{run.model}</span>
        {run.autoApprove !== undefined && (
          <span className="rounded-full border border-primary/20 px-2 py-0.5 text-[10px] text-muted-foreground">
            {run.autoApprove ? 'Oto-onay açık' : 'Oto-onay kapalı'}
          </span>
        )}
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${runTone}`}>
          <StatusIcon status={run.status === 'completed' ? 'ok' : run.status} />
          {STATUS_LABEL[run.status] || run.status}
        </span>
      </div>

      <div className="px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background/60">
            <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-[10px] text-muted-foreground">
            {doneSteps}/{totalSteps || '?'} adım
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {(run.steps || []).map((step) => (
            <div key={`${step.idx}-${step.title}`} className="space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] text-secondary">
                <Bot className="h-3.5 w-3.5 text-primary/70" />
                <span className="font-semibold">Adım {step.idx}</span>
                <span className="text-muted-foreground">{step.status === 'tool' ? `araç: ${step.tool}` : step.status}</span>
              </div>
              {(toolCallsByStep.get(step.idx) || []).map((call) => (
                <ToolCallCard key={call.id} call={call} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
