'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Cpu,
  FileText,
  FolderKanban,
  Lightbulb,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
  BookmarkPlus,
  ExternalLink,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStore, type WorkspaceProject, type WorkspaceArtifact } from '@/store'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'

type WorkspaceTab = 'start' | 'projects' | 'memory'

type MemoryItem = {
  id: string
  memory: string
  created_at?: string
}

type QuickStart = {
  id: string
  title: string
  description: string
  icon: typeof BookOpen
  projectName: string
  instructions: string
  memoryMode: 'project' | 'global' | 'off'
}

const quickStarts: QuickStart[] = [
  {
    id: 'code',
    title: 'Kodlama & Mimari',
    description: 'Yazılım geliştirme, mimari kararlar, hata ayıklama ve kod refactoring odağı.',
    icon: Code2,
    projectName: 'Yazılım & Kodlama',
    instructions: 'Kıdemli bir yazılım mimarı ve mühendisi olarak yanıt ver. Temiz kod prensiplerini, tür güvenliğini ve en iyi pratikleri uygula. Çözümleri pratik, çalışır kod blokları ve kısa gerekçelerle sun.',
    memoryMode: 'project',
  },
  {
    id: 'research',
    title: 'Araştır ve Karar Ver',
    description: 'Kaynakları karşılaştır, seçenekleri netleştir ve kısa bir karar özeti oluştur.',
    icon: BookOpen,
    projectName: 'Yeni Araştırma',
    instructions: 'Kaynaklı, dengeli ve karar vermeyi kolaylaştıran sonuçlar üret. Belirsizlikleri açıkça belirt, artıları ve eksileri karşılaştırmalı özetle.',
    memoryMode: 'project',
  },
  {
    id: 'write',
    title: 'Yazı & İçerik Atölyesi',
    description: 'Taslağını hedef kitleye ve istediğin tona göre adım adım profesyonelce iyileştir.',
    icon: FileText,
    projectName: 'Yazı Atölyesi',
    instructions: 'Türkçe, akıcı ve amaç odaklı yaz. Önce kısa bir plan öner, ardından düzenlenebilir kaliteli bir taslak üret.',
    memoryMode: 'project',
  },
  {
    id: 'plan',
    title: 'Plan & Strateji',
    description: 'Hedeflerini önceliklendir, uygulanabilir küçük adımlara ayır ve takip et.',
    icon: CheckCircle2,
    projectName: 'Odak Planım',
    instructions: 'Planları gerçekçi süre, öncelik ve sonraki somut adımlarla hazırla. Gereksiz ayrıntıdan kaçın, eyleme dönüştürülebilir net maddeler ver.',
    memoryMode: 'global',
  },
  {
    id: 'learn',
    title: 'Öğrenme & Analiz Koçu',
    description: 'Bir konuyu seviyene uygun mikro çalışma planı ve pratiklerle derinlemesine öğren.',
    icon: Lightbulb,
    projectName: 'Öğrenme Alanım',
    instructions: 'Kavramları somut örneklerle açıkla, kısa alıştırmalar sun ve anlamadığım noktaları tespit etmek için sorular sor.',
    memoryMode: 'project',
  },
]

function readableDate(value?: string) {
  if (!value) return 'Yeni'
  const date = new Date(value)
  return Number.isNaN(date.valueOf())
    ? 'Yakın zamanda'
    : new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' }).format(date)
}

export default function WorkspaceHub() {
  const { user } = useAuth()
  const {
    isWorkspaceHubOpen: open,
    setIsWorkspaceHubOpen: setOpen,
    workspaceProjects,
    setWorkspaceProjects,
    activeProject,
    setActiveProject,
    workspaceArtifacts,
    setWorkspaceArtifacts,
    addWorkspaceArtifact,
  } = useStore()

  const [tab, setTab] = useState<WorkspaceTab>('start')
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [selectedProject, setSelectedProject] = useState<WorkspaceProject | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [memoryEnabled, setMemoryEnabled] = useState(true)
  const [syncMode, setSyncMode] = useState<'local_first' | 'cross_device'>('cross_device')

  // Custom project creation form
  const [showNewProjectForm, setShowNewProjectForm] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customDescription, setCustomDescription] = useState('')
  const [customInstructions, setCustomInstructions] = useState('')
  const [customMemoryMode, setCustomMemoryMode] = useState<'project' | 'global' | 'off'>('project')

  // Artifact creation form
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')

  const [isDesktop, setIsDesktop] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState<Record<string, unknown> | null>(null)

  const getHeaders = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token || useStore.getState().authToken
      return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      }
    } catch {
      return { 'Content-Type': 'application/json' }
    }
  }, [])

  const request = useCallback(
    async <T,>(path: string, init: RequestInit = {}) => {
      const headers = await getHeaders()
      const response = await fetch(new URL(path, window.location.origin).toString(), {
        ...init,
        headers: { ...headers, ...(init.headers ?? {}) },
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.detail ?? 'İşlem tamamlanamadı')
      return body as T
    },
    [getHeaders]
  )

  // Background sync for projects & memory
  const loadWorkspace = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session && !user) return

      setLoading(true)
      const [projectResult, memoryResult, settingResult] = await Promise.allSettled([
        request<{ projects: WorkspaceProject[] }>('/api/projects'),
        request<{ memories: MemoryItem[] }>('/api/workspace/memories'),
        request<{ settings: { memory_enabled: boolean; sync_mode: 'local_first' | 'cross_device' } }>('/api/workspace/memory-settings'),
      ])

      if (projectResult.status === 'fulfilled' && projectResult.value.projects) {
        const fetched = projectResult.value.projects
        if (fetched.length > 0) {
          // Merge server projects with existing local-first projects
          setWorkspaceProjects((prev) => {
            const map = new Map<string, WorkspaceProject>()
            for (const p of prev) map.set(p.id, p)
            for (const p of fetched) map.set(p.id, p)
            return Array.from(map.values())
          })
        }
      }

      if (memoryResult.status === 'fulfilled' && memoryResult.value.memories) {
        setMemories(memoryResult.value.memories ?? [])
      }

      if (settingResult.status === 'fulfilled' && settingResult.value.settings) {
        setMemoryEnabled(settingResult.value.settings.memory_enabled ?? true)
        setSyncMode(settingResult.value.settings.sync_mode ?? 'cross_device')
      }
    } catch (error) {
      console.warn('Workspace background sync failed, continuing local-first:', error)
    } finally {
      setLoading(false)
    }
  }, [user, request, setWorkspaceProjects])

  useEffect(() => {
    setIsDesktop(typeof window !== 'undefined' && 'luminaDesktop' in window)
  }, [])

  useEffect(() => {
    if (open) void loadWorkspace()
  }, [loadWorkspace, open])

  useEffect(() => {
    if (!open || !isDesktop) return
    fetch(new URL('/api/ollama/status', window.location.origin).toString())
      .then((response) => (response.ok ? response.json() : null))
      .then((status) => setOllamaStatus(status && typeof status === 'object' ? status : null))
      .catch(() => setOllamaStatus(null))
  }, [isDesktop, open])

  // Current project artifacts list
  const currentArtifacts: WorkspaceArtifact[] = useMemo(() => {
    if (!selectedProject) return []
    return workspaceArtifacts[selectedProject.id] || []
  }, [selectedProject, workspaceArtifacts])

  const createFromQuickStart = async (template: QuickStart) => {
    const tempId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const newProject: WorkspaceProject = {
      id: tempId,
      name: template.projectName,
      icon: template.id,
      color: template.id === 'code' ? 'emerald' : template.id === 'research' ? 'sky' : 'violet',
      description: template.description,
      instructions: template.instructions,
      memory_mode: template.memoryMode,
      updated_at: new Date().toISOString(),
    }

    // 0ms Optimistic local update
    setWorkspaceProjects((prev) => [newProject, ...prev])
    setSelectedProject(newProject)
    setActiveProject(newProject)
    setTab('projects')
    toast.success(`'${newProject.name}' çalışma alanı hazırlandı ve aktif edildi!`)

    // Background sync
    try {
      const result = await request<{ project: WorkspaceProject }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: newProject.name,
          icon: newProject.icon,
          color: newProject.color,
          description: newProject.description,
          instructions: newProject.instructions,
          memory_mode: newProject.memory_mode,
        }),
      })

      if (result?.project?.id) {
        // Update local project with server-generated ID
        const serverProj = result.project
        setWorkspaceProjects((prev) =>
          prev.map((p) => (p.id === tempId ? serverProj : p))
        )
        setSelectedProject((curr) => (curr?.id === tempId ? serverProj : curr))
        setActiveProject(serverProj)
      }
    } catch (e) {
      console.warn('Project saved locally, server sync deferred:', e)
    }
  }

  const createCustomProject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customName.trim()) return

    setSaving(true)
    const tempId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const newProject: WorkspaceProject = {
      id: tempId,
      name: customName.trim(),
      icon: 'sparkles',
      color: 'violet',
      description: customDescription.trim(),
      instructions: customInstructions.trim(),
      memory_mode: customMemoryMode,
      updated_at: new Date().toISOString(),
    }

    // 0ms instant update
    setWorkspaceProjects((prev) => [newProject, ...prev])
    setSelectedProject(newProject)
    setActiveProject(newProject)
    setShowNewProjectForm(false)
    setCustomName('')
    setCustomDescription('')
    setCustomInstructions('')
    toast.success(`'${newProject.name}' çalışma alanı oluşturuldu ve aktif edildi!`)

    try {
      const result = await request<{ project: WorkspaceProject }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: newProject.name,
          icon: newProject.icon,
          color: newProject.color,
          description: newProject.description,
          instructions: newProject.instructions,
          memory_mode: newProject.memory_mode,
        }),
      })

      if (result?.project?.id) {
        const serverProj = result.project
        setWorkspaceProjects((prev) =>
          prev.map((p) => (p.id === tempId ? serverProj : p))
        )
        setSelectedProject((curr) => (curr?.id === tempId ? serverProj : curr))
        setActiveProject(serverProj)
      }
    } catch (err) {
      console.warn('Custom project stored locally:', err)
    } finally {
      setSaving(false)
    }
  }

  const openProject = async (project: WorkspaceProject) => {
    setSelectedProject(project)
    // Fetch artifacts from server if available
    try {
      const detail = await request<{ artifacts: WorkspaceArtifact[] }>(`/api/projects/${project.id}`)
      if (detail.artifacts) {
        setWorkspaceArtifacts(project.id, detail.artifacts)
      }
    } catch {
      // Local artifacts already in Zustand store
    }
  }

  const deleteProject = async (projectId: string) => {
    // Optimistic removal
    setWorkspaceProjects((prev) => prev.filter((p) => p.id !== projectId))
    if (activeProject?.id === projectId) {
      setActiveProject(null)
    }
    if (selectedProject?.id === projectId) {
      setSelectedProject(null)
    }
    toast.success('Çalışma alanı silindi')

    try {
      await request(`/api/projects/${projectId}`, { method: 'DELETE' })
    } catch (err) {
      console.warn('Failed to delete on server:', err)
    }
  }

  const createArtifact = async () => {
    if (!selectedProject || !noteTitle.trim() || !noteContent.trim()) return
    setSaving(true)

    const newArtifact: WorkspaceArtifact = {
      id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: noteTitle.trim(),
      content: noteContent.trim(),
      kind: sourceUrl.trim() ? 'research' : 'note',
      project_id: selectedProject.id,
      source_urls: sourceUrl.trim() ? [sourceUrl.trim()] : [],
      updated_at: new Date().toISOString(),
    }

    // 0ms instant update
    addWorkspaceArtifact(selectedProject.id, newArtifact)
    setNoteTitle('')
    setNoteContent('')
    setSourceUrl('')
    toast.success('Çıktı projeye kaydedildi')

    try {
      await request<{ artifact: WorkspaceArtifact }>(`/api/projects/${selectedProject.id}/artifacts`, {
        method: 'POST',
        body: JSON.stringify({
          title: newArtifact.title,
          content: newArtifact.content,
          kind: newArtifact.kind,
          source_urls: newArtifact.source_urls,
        }),
      })
    } catch (err) {
      console.warn('Artifact stored locally:', err)
    } finally {
      setSaving(false)
    }
  }

  const saveMemorySettings = async (nextEnabled: boolean, nextSyncMode = syncMode) => {
    setMemoryEnabled(nextEnabled)
    setSyncMode(nextSyncMode)
    try {
      await request('/api/workspace/memory-settings', {
        method: 'PUT',
        body: JSON.stringify({ memory_enabled: nextEnabled, sync_mode: nextSyncMode }),
      })
      toast.success('Hafıza tercihleri güncellendi')
    } catch (error) {
      setMemoryEnabled(!nextEnabled)
      toast.error(error instanceof Error ? error.message : 'Tercih kaydedilemedi')
    }
  }

  const removeMemory = async (memoryId: string) => {
    if (!memoryId) return
    try {
      await request(`/api/workspace/memories/${encodeURIComponent(memoryId)}`, { method: 'DELETE' })
      setMemories((previous) => previous.filter((memory) => memory.id !== memoryId))
      toast.success('Hafıza silindi')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Hafıza silinemedi')
    }
  }

  return (
    <>
      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-2xl border border-primary/25 bg-background/95 px-4 py-3 text-sm font-medium text-foreground shadow-2xl shadow-black/25 backdrop-blur transition hover:border-primary/50 hover:bg-card"
        aria-label="Lumina çalışma alanını aç"
      >
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="hidden sm:inline">
          {activeProject ? activeProject.name : 'Çalışma Alanı'}
        </span>
      </button>

      {/* Workspace Hub Drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Lumina çalışma alanı"
        >
          <section className="flex h-full w-full max-w-xl flex-col border-l border-border bg-background shadow-2xl">
            {/* Header */}
            <header className="flex items-start justify-between border-b border-border px-5 py-5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                    Lumina Çalışma Alanı
                  </span>
                  {activeProject && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                      <Check className="h-3 w-3" /> {activeProject.name}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-xl font-semibold text-foreground">
                  İşini düzenle, bağlamını kontrol et
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Projeler, kaydedilmiş çıktılar ve yapay zeka talimatların tek yerde.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                aria-label="Paneli kapat"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {/* Navigation Tabs */}
            <nav className="grid grid-cols-3 border-b border-border px-3 pt-3" aria-label="Çalışma alanı bölümleri">
              {([
                ['start', 'Başla', Sparkles],
                ['projects', `Projeler (${workspaceProjects.length})`, FolderKanban],
                ['memory', 'Hafıza', Brain],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id as WorkspaceTab)}
                  className={`flex items-center justify-center gap-2 rounded-t-xl px-3 py-3 text-sm font-medium transition ${
                    tab === id
                      ? 'border-b-2 border-primary bg-muted text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </nav>

            {/* Content Area */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              {loading && workspaceProjects.length === 0 ? (
                <div className="flex h-36 items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" />
                  Çalışma alanın hazırlanıyor…
                </div>
              ) : tab === 'start' ? (
                <div className="space-y-4">
                  {/* Current Active Workspace Summary */}
                  {activeProject ? (
                    <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                            Şu An Aktif Çalışma Alanı
                          </p>
                          <h3 className="mt-1 font-semibold text-foreground text-base">
                            {activeProject.name}
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                            {activeProject.instructions || activeProject.description || 'Aktif proje talimatları sohbete iletiliyor.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProject(activeProject)
                            setTab('projects')
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90"
                        >
                          İncele
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : workspaceProjects[0] ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProject(workspaceProjects[0])
                        setSelectedProject(workspaceProjects[0])
                        setTab('projects')
                        toast.success(`'${workspaceProjects[0].name}' aktif edildi!`)
                      }}
                      className="w-full rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 to-transparent p-4 text-left transition hover:border-primary/45"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">
                            Önerilen Çalışma Alanı
                          </p>
                          <p className="mt-1 font-medium text-foreground">
                            {workspaceProjects[0].name} projesine devam et
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Bu projeyi sohbette aktif yapmak için tıkla.
                          </p>
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-primary" />
                      </div>
                    </button>
                  ) : null}

                  {/* Desktop Ollama info */}
                  {isDesktop && (
                    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
                      <Cpu className="h-5 w-5 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm">Yerel Model Sağlığı</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {ollamaStatus?.available === true || ollamaStatus?.running === true
                            ? 'Ollama hazır. Yerel modellerin bu bilgisayarda çalışabilir.'
                            : 'Ollama durumu kontrol ediliyor veya yerel hizmet kapalı.'}
                        </p>
                      </div>
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          ollamaStatus?.available === true || ollamaStatus?.running === true
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                        }`}
                        aria-label="Yerel model durumu"
                      />
                    </div>
                  )}

                  {/* Intro Callout */}
                  <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                    <p className="font-medium text-foreground text-sm">Bugün neyi ilerletmek istiyorsun?</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Bir çalışma alanı seç veya oluştur. Lumina, modelin sistem talimatlarını ve hafızasını buna göre optimize eder.
                    </p>
                  </div>

                  {/* Quick Starts Grid */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {quickStarts.map((item) => {
                      const Icon = item.icon
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={saving}
                          onClick={() => void createFromQuickStart(item)}
                          className="group rounded-2xl border border-border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-muted disabled:opacity-60 flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <Icon className="h-5 w-5 text-primary" />
                              <span className="text-[10px] text-muted-foreground uppercase font-medium">Hızlı Kurulum</span>
                            </div>
                            <p className="mt-3 font-medium text-foreground text-sm">{item.title}</p>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground line-clamp-2">
                              {item.description}
                            </p>
                          </div>
                          <span className="mt-4 inline-flex items-center text-xs font-medium text-primary">
                            Projeyi hazırla{' '}
                            <ChevronRight className="ml-1 h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : tab === 'projects' ? (
                <div className="space-y-4">
                  {!selectedProject ? (
                    <>
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="font-medium text-foreground text-base">Çalışma Alanların</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Her alan kendi yapay zeka talimatlarını ve çıktılarını barındırır.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowNewProjectForm(!showNewProjectForm)}
                          className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 transition"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {showNewProjectForm ? 'Vazgeç' : 'Yeni Alan'}
                        </button>
                      </div>

                      {/* New Custom Project Inline Form */}
                      {showNewProjectForm && (
                        <form
                          onSubmit={createCustomProject}
                          className="rounded-2xl border border-primary/30 bg-card p-4 space-y-3"
                        >
                          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                            Yeni Özel Çalışma Alanı Oluştur
                          </p>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Alan Adı *</label>
                            <input
                              required
                              value={customName}
                              onChange={(e) => setCustomName(e.target.value)}
                              placeholder="Örn: Finans & Bütçe Yönetimi"
                              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Açıklama</label>
                            <input
                              value={customDescription}
                              onChange={(e) => setCustomDescription(e.target.value)}
                              placeholder="Bu alanda neler yapılacak?"
                              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">
                              Yapay Zeka Talimatı (System Prompt)
                            </label>
                            <textarea
                              rows={3}
                              value={customInstructions}
                              onChange={(e) => setCustomInstructions(e.target.value)}
                              placeholder="Modelin bu alanda nasıl davranmasını istersiniz? (Örn: Kıdemli finans analisti gibi yanıt ver...)"
                              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                            />
                          </div>
                          <div className="flex items-center justify-between pt-2">
                            <div className="flex items-center gap-2">
                              <label className="text-xs text-muted-foreground">Hafıza:</label>
                              <select
                                value={customMemoryMode}
                                onChange={(e) => setCustomMemoryMode(e.target.value as 'project' | 'global' | 'off')}
                                className="rounded-lg border border-input bg-background px-2 py-1 text-xs outline-none focus:border-primary"
                              >
                                <option value="project">Bu Alana Özel</option>
                                <option value="global">Genel Hafıza</option>
                                <option value="off">Kapalı</option>
                              </select>
                            </div>
                            <button
                              type="submit"
                              disabled={saving || !customName.trim()}
                              className="rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
                            >
                              Oluştur ve Aktif Et
                            </button>
                          </div>
                        </form>
                      )}

                      {workspaceProjects.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                          Henüz bir çalışma alanı yok. Yukarıdan &quot;Yeni Alan&quot; oluşturabilir veya &quot;Başla&quot; sekmesindeki hazır şablonları kullanabilirsiniz.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {workspaceProjects.map((project) => {
                            const isActive = activeProject?.id === project.id
                            return (
                              <div
                                key={project.id}
                                className={`flex items-center justify-between rounded-xl border p-4 text-left transition ${
                                  isActive
                                    ? 'border-primary/50 bg-primary/10'
                                    : 'border-border bg-card hover:border-primary/30 hover:bg-muted'
                                }`}
                              >
                                <div
                                  onClick={() => void openProject(project)}
                                  className="flex-1 cursor-pointer min-w-0 pr-3"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-foreground text-sm truncate">
                                      {project.name}
                                    </span>
                                    {isActive && (
                                      <span className="rounded-full bg-emerald-500/20 text-emerald-400 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1">
                                        <Check className="h-3 w-3" /> Aktif
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                                    {project.instructions || project.description || 'Çıktıları ve talimatları yönet'}
                                  </p>
                                  <span className="text-[10px] text-muted-foreground mt-2 block">
                                    {readableDate(project.updated_at)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {!isActive && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveProject(project)
                                        toast.success(`'${project.name}' aktif çalışma alanı yapıldı!`)
                                      }}
                                      className="rounded-lg border border-primary/30 bg-primary/15 hover:bg-primary/25 px-2.5 py-1.5 text-xs text-primary font-medium transition"
                                    >
                                      Aktif Yap
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void openProject(project)}
                                    className="rounded-lg bg-muted hover:bg-accent px-2.5 py-1.5 text-xs text-foreground transition"
                                  >
                                    Yönet
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteProject(project.id)}
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                                    title="Alanı Sil"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    /* Project Details & Artifacts View */
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(null)}
                        className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                      >
                        ← Tüm Projeler
                      </button>

                      {/* Project Header Card */}
                      <div className="rounded-2xl border border-border bg-card p-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-[10px] uppercase tracking-wider text-primary font-semibold">
                              Çalışma Alanı Detayı
                            </p>
                            <h3 className="mt-1 text-lg font-bold text-foreground">
                              {selectedProject.name}
                            </h3>
                          </div>
                          {activeProject?.id === selectedProject.id ? (
                            <span className="rounded-full bg-emerald-500/20 text-emerald-400 px-2.5 py-1 text-xs font-semibold flex items-center gap-1">
                              <Check className="h-3.5 w-3.5" /> Aktif Çalışma Alanı
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveProject(selectedProject)
                                toast.success(`'${selectedProject.name}' aktif çalışma alanı yapıldı!`)
                              }}
                              className="rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                            >
                              Sohbette Bu Alanı Kullan
                            </button>
                          )}
                        </div>

                        {selectedProject.description && (
                          <p className="mt-2 text-xs leading-5 text-muted-foreground">
                            {selectedProject.description}
                          </p>
                        )}

                        {selectedProject.instructions && (
                          <div className="mt-3 p-2.5 rounded-xl bg-muted/60 border border-border/50 text-xs">
                            <span className="text-[10px] font-semibold uppercase text-primary block mb-1">
                              Yapay Zeka Talimatı
                            </span>
                            <p className="text-muted-foreground leading-5 italic">
                              &quot;{selectedProject.instructions}&quot;
                            </p>
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            Hafıza: {selectedProject.memory_mode === 'project' ? 'Yalnızca bu alan' : selectedProject.memory_mode === 'global' ? 'Genel' : 'Kapalı'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteProject(selectedProject.id)}
                            className="text-destructive hover:underline"
                          >
                            Alanı Sil
                          </button>
                        </div>
                      </div>

                      {/* Add Output / Artifact Form */}
                      <div className="rounded-2xl border border-border bg-card p-4">
                        <p className="font-medium text-sm text-foreground flex items-center gap-1.5">
                          <BookmarkPlus className="h-4 w-4 text-primary" />
                          Hızlı Not veya Çıktı Ekle
                        </p>
                        <input
                          value={noteTitle}
                          onChange={(e) => setNoteTitle(e.target.value)}
                          placeholder="Çıktı başlığı (Örn: Veritabanı Şeması Taslağı)"
                          className="mt-3 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                        />
                        <textarea
                          rows={3}
                          value={noteContent}
                          onChange={(e) => setNoteContent(e.target.value)}
                          placeholder="Notunu, kod parçacığını veya araştırma özetini yapıştır…"
                          className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                        />
                        <input
                          value={sourceUrl}
                          onChange={(e) => setSourceUrl(e.target.value)}
                          placeholder="İsteğe bağlı kaynak URL bağlantısı (https://...)"
                          className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                        />
                        <button
                          type="button"
                          disabled={saving || !noteTitle.trim() || !noteContent.trim()}
                          onClick={() => void createArtifact()}
                          className="mt-3 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                        >
                          Çıktıyı Kaydet
                        </button>
                      </div>

                      {/* Artifacts List */}
                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <p className="font-semibold text-sm text-foreground">
                            Kaydedilen Çıktılar ({currentArtifacts.length})
                          </p>
                        </div>
                        {currentArtifacts.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                            Bu alanda henüz kaydedilmiş çıktı yok. Sohbetteki yapay zeka mesajlarındaki &quot;Çalışma Alanına Kaydet&quot; ikonuna tıklayarak veya yukarıdaki formla ekleyebilirsiniz.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {currentArtifacts.map((artifact) => (
                              <article key={artifact.id} className="rounded-xl border border-border bg-card p-3">
                                <div className="flex items-center justify-between gap-3">
                                  <p className="font-semibold text-foreground text-xs">{artifact.title}</p>
                                  <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] text-muted-foreground uppercase">
                                    {artifact.kind}
                                  </span>
                                </div>
                                <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-muted-foreground whitespace-pre-wrap">
                                  {artifact.content}
                                </p>
                                {artifact.source_urls?.[0] && (
                                  <a
                                    href={artifact.source_urls[0]}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mt-2 inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    {artifact.source_urls[0]}
                                  </a>
                                )}
                              </article>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Memory Tab */
                <div className="space-y-5">
                  <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-medium text-foreground text-sm">Hafıza Kullanımı</p>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          Lumina&apos;nın önceki bağlam ve kararları yanıtlara otomatik dahil edip etmeyeceğini belirlersiniz.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void saveMemorySettings(!memoryEnabled)}
                        className={`relative h-6 w-11 rounded-full transition ${
                          memoryEnabled ? 'bg-primary' : 'bg-muted'
                        }`}
                        aria-label="Hafıza kullanımını değiştir"
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
                            memoryEnabled ? 'left-5' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="mt-4 border-t border-border pt-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Cihazlar Arası Devamlılık
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void saveMemorySettings(memoryEnabled, 'local_first')}
                          className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                            syncMode === 'local_first'
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'border-border text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          <span className="font-semibold block">Yerel Öncelikli</span>
                          <span className="mt-1 block text-[11px] font-normal">
                            Bağlamı bu bilgisayarda tut.
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveMemorySettings(memoryEnabled, 'cross_device')}
                          className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                            syncMode === 'cross_device'
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'border-border text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          <span className="font-semibold block">Cihazlar Arası</span>
                          <span className="mt-1 block text-[11px] font-normal">
                            Projelerine her yerden devam et.
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="font-semibold text-sm text-foreground">Kaydedilmiş Hafızalar</p>
                      <span className="text-xs text-muted-foreground">{memories.length} kayıt</span>
                    </div>
                    {memories.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                        Henüz görüntülenecek bir hafıza kaydı yok. Lumina yalnızca kalıcı olabilecek bağlamsal bilgiler için hafıza oluşturur.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {memories.map((memory) => (
                          <div
                            key={memory.id || memory.memory}
                            className="flex items-start gap-3 rounded-xl border border-border bg-card p-3"
                          >
                            <Brain className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs leading-5 text-foreground">{memory.memory}</p>
                              <p className="mt-1 text-[10px] text-muted-foreground">
                                {readableDate(memory.created_at)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void removeMemory(memory.id)}
                              className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-destructive"
                              aria-label="Hafızayı sil"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
