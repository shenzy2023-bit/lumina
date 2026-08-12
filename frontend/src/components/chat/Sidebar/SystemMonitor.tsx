'use client'
import { useEffect, useState, useCallback } from 'react'
import { Cpu, MemoryStick, Monitor, Zap, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Stats {
  cpu: { percent: number; cores_physical: number; cores_logical: number; freq_mhz: number | null }
  ram: { total_gb: number; used_gb: number; available_gb: number; percent: number }
  gpu: { available: boolean; name?: string; total_vram_gb?: number; used_vram_gb?: number; percent?: number }
  platform: string
}

function ProgressBar({ value, color }: { value: number; color: string }) {
  const clamp = Math.min(100, Math.max(0, value))
  const danger = clamp > 85
  return (
    <div className="h-1.5 w-full rounded-full bg-primary/10 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-500 ${danger ? 'bg-red-500' : color}`}
        style={{ width: `${clamp}%` }}
      />
    </div>
  )
}

export default function SystemMonitor() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [activeModel, setActiveModel] = useState<string | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)

  const fetchStats = useCallback(async () => {
    try {
      const [statsRes, modelRes] = await Promise.all([
        fetch('/api/system/stats').then(r => r.json()),
        fetch('/api/model/status').then(r => r.json())
      ])
      setStats(statsRes)
      setActiveModel(modelRes.active_model)
    } catch {
      // Silently ignore — backend may not be up yet
    }
  }, [])

  useEffect(() => {
    fetchStats()
    const interval = setInterval(fetchStats, 5000)
    return () => clearInterval(interval)
  }, [fetchStats])

  if (!stats) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/30 p-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <Monitor size={12} />
          <span className="uppercase font-medium">Sistem Monitörü</span>
        </div>
        <div className="text-center py-2 text-muted-foreground/60">Bağlanıyor...</div>
      </div>
    )
  }

  return (
    <div 
      className="flex flex-col gap-3 rounded-xl border border-primary/15 bg-accent/30 p-3 cursor-pointer transition-all duration-200"
      onMouseEnter={() => setIsExpanded(true)}
      onMouseLeave={() => setIsExpanded(false)}
      onClick={() => setIsExpanded(!isExpanded)}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium uppercase text-primary">
          <Monitor size={12} />
          Sistem Monitörü
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); fetchStats(); }}
          className="rounded p-0.5 text-muted-foreground hover:text-primary transition-colors"
          title="Yenile"
        >
          <RefreshCw size={10} />
        </button>
      </div>

      <div className={`flex flex-col gap-3 overflow-hidden transition-all duration-300 ${isExpanded ? 'max-h-[500px] opacity-100 mt-1' : 'max-h-0 opacity-0 m-0 pointer-events-none'}`}>
        {/* Active Model */}
        {activeModel && (
          <div className="flex items-center gap-1.5 rounded-lg bg-primary/10 px-2 py-1">
            <Zap size={10} className="text-primary shrink-0" />
            <span className="text-[10px] font-medium text-primary truncate">{activeModel}</span>
          </div>
        )}

        {/* CPU */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Cpu size={10} />
              <span>CPU</span>
              <span className="text-muted-foreground/60">({stats.cpu.cores_logical} çekirdek)</span>
            </div>
            <span className={`text-[10px] font-bold ${stats.cpu.percent > 85 ? 'text-red-400' : 'text-primary'}`}>
              {stats.cpu.percent.toFixed(0)}%
            </span>
          </div>
          <ProgressBar value={stats.cpu.percent} color="bg-blue-500" />
        </div>

        {/* RAM */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <MemoryStick size={10} />
              <span>RAM</span>
              <span className="text-muted-foreground/60">
                {stats.ram.used_gb.toFixed(1)}/{stats.ram.total_gb.toFixed(0)} GB
              </span>
            </div>
            <span className={`text-[10px] font-bold ${stats.ram.percent > 85 ? 'text-red-400' : 'text-primary'}`}>
              {stats.ram.percent.toFixed(0)}%
            </span>
          </div>
          <ProgressBar value={stats.ram.percent} color="bg-purple-500" />
        </div>

        {/* GPU (if available) */}
        {stats.gpu?.available && stats.gpu.total_vram_gb && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Zap size={10} />
                <span className="truncate max-w-[80px]" title={stats.gpu.name}>{stats.gpu.name?.split(' ').pop()}</span>
                <span className="text-muted-foreground/60">
                  {(stats.gpu.used_vram_gb || 0).toFixed(1)}/{stats.gpu.total_vram_gb.toFixed(0)} GB
                </span>
              </div>
              <span className={`text-[10px] font-bold ${(stats.gpu.percent || 0) > 85 ? 'text-red-400' : 'text-primary'}`}>
                {(stats.gpu.percent || 0).toFixed(0)}%
              </span>
            </div>
            <ProgressBar value={stats.gpu.percent || 0} color="bg-green-500" />
          </div>
        )}
      </div>
    </div>
  )
}
