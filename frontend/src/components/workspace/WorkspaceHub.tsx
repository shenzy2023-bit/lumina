'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronRight,
  Cpu,
  FileText,
  FolderKanban,
  Lightbulb,
  Loader2,
  LockKeyhole,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStore } from '@/store'

type WorkspaceTab = 'start' | 'projects' | 'memory'

type Project = {
  id: string
  name: string
  icon: string
  color: string
  description: string
  instructions: string
  memory_mode: 'project' | 'global' | 'off'
  updated_at?: string
}

type Artifact = {
  id: string
  title: string
  content: string
  kind: string
  source_urls?: string[]
  updated_at?: string
}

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
    id: 'research',
    title: 'Araştır ve karar ver',
    description: 'Kaynakları karşılaştır, seçenekleri netleştir ve kısa bir karar özeti oluştur.',
    icon: BookOpen,
    projectName: 'Yeni araştırma',
    instructions: 'Kaynaklı, dengeli ve karar vermeyi kolaylaştıran sonuçlar üret. Belirsizlikleri açıkça belirt.',
    memoryMode: 'project',
  },
  {
    id: 'write',
    title: 'Yazıyı geliştir',
    description: 'Taslağını hedef kitleye ve istediğin tona göre adım adım iyileştir.',
    icon: FileText,
    projectName: 'Yazı atölyesi',
    instructions: 'Türkçe, akıcı ve amaç odaklı yaz. Önce kısa bir plan öner, ardından düzenlenebilir taslak üret.',
    memoryMode: 'project',
  },
  {
    id: 'plan',
    title: 'Plan yap',
    description: 'Hedeflerini önceliklendir, uygulanabilir küçük adımlara ayır ve takip et.',
    icon: CheckCircle2,
    projectName: 'Odak planım',
    instructions: 'Planları gerçekçi süre, öncelik ve sonraki somut adımlarla hazırla. Gereksiz ayrıntıdan kaçın.',
    memoryMode: 'global',
  },
  {
    id: 'learn',
    title: 'Öğrenme koçu',
    description: 'Bir konuyu seviyene uygun mikro çalışma planı ve pratiklerle öğren.',
    icon: Lightbulb,
    projectName: 'Öğrenme alanım',
    instructions: 'Kavramları örneklerle açıkla, kısa alıştırmalar sun ve anlamadığım noktaları tespit etmek için sorular sor.',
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
  const authToken = useStore((state) => state.authToken)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<WorkspaceTab>('start')
  const [projects, setProjects] = useState<Project[]>([])
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [memoryEnabled, setMemoryEnabled] = useState(true)
  const [syncMode, setSyncMode] = useState<'local_first' | 'cross_device'>('cross_device')
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [isDesktop, setIsDesktop] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState<Record<string, unknown> | null>(null)

  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    }),
    [authToken]
  )

  const request = useCallback(
    async <T,>(path: string, init: RequestInit = {}) => {
      const response = await fetch(new URL(path, window.location.origin).toString(), {
        ...init,
        headers: { ...headers, ...(init.headers ?? {}) },
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.detail ?? 'İşlem tamamlanamadı')
      return body as T
    },
    [headers]
  )

  const loadWorkspace = useCallback(async () => {
    if (!authToken) return
    setLoading(true)
    try {
      const [projectResult, memoryResult, settingResult] = await Promise.all([
        request<{ projects: Project[] }>('/api/projects'),
        request<{ memories: MemoryItem[] }>('/api/workspace/memories'),
        request<{ settings: { memory_enabled: boolean; sync_mode: 'local_first' | 'cross_device' } }>('/api/workspace/memory-settings'),
      ])
      setProjects(projectResult.projects ?? [])
      setMemories(memoryResult.memories ?? [])
      setMemoryEnabled(settingResult.settings?.memory_enabled ?? true)
      setSyncMode(settingResult.settings?.sync_mode ?? 'cross_device')
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [authToken, request])

  useEffect(() => {
    setIsDesktop(typeof window !== 'undefined' && 'luminaDesktop' in window)
  }, [])

  useEffect(() => {
    if (open) void loadWorkspace()
  }, [loadWorkspace, open])

  useEffect(() => {
    if (!open || !isDesktop) return
    fetch(new URL('/api/ollama/status', window.location.origin).toString())
      .then((response) => response.ok ? response.json() : null)
      .then((status) => setOllamaStatus(status && typeof status === 'object' ? status : null))
      .catch(() => setOllamaStatus(null))
  }, [isDesktop, open])

  const createFromQuickStart = async (template: QuickStart) => {
    if (!authToken) {
      toast.error('Çalışma alanı için önce giriş yapmalısınız')
      return
    }
    setSaving(true)
    try {
      const result = await request<{ project: Project }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: template.projectName,
          icon: template.id,
          color: template.id === 'research' ? 'sky' : template.id === 'plan' ? 'emerald' : 'violet',
          description: template.description,
          instructions: template.instructions,
          memory_mode: template.memoryMode,
        }),
      })
      setProjects((previous) => [result.project, ...previous])
      setSelectedProject(result.project)
      setArtifacts([])
      setTab('projects')
      toast.success('Proje hazır. Sohbete hedefinizi yazarak devam edebilirsiniz.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Proje oluşturulamadı')
    } finally {
      setSaving(false)
    }
  }

  const openProject = async (project: Project) => {
    setSelectedProject(project)
    try {
      const detail = await request<{ artifacts: Artifact[] }>(`/api/projects/${project.id}`)
      setArtifacts(detail.artifacts ?? [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Proje açılamadı')
    }
  }

  const createArtifact = async () => {
    if (!selectedProject || !noteTitle.trim() || !noteContent.trim()) return
    setSaving(true)
    try {
      const result = await request<{ artifact: Artifact }>(`/api/projects/${selectedProject.id}/artifacts`, {
        method: 'POST',
        body: JSON.stringify({
          title: noteTitle,
          content: noteContent,
          kind: sourceUrl.trim() ? 'research' : 'note',
          source_urls: sourceUrl.trim() ? [sourceUrl.trim()] : [],
        }),
      })
      setArtifacts((previous) => [result.artifact, ...previous])
      setNoteTitle('')
      setNoteContent('')
      setSourceUrl('')
      toast.success('Çıktı projeye kaydedildi')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Çıktı kaydedilemedi')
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-2xl border border-primary/25 bg-background/95 px-4 py-3 text-sm font-medium text-foreground shadow-2xl shadow-black/25 backdrop-blur transition hover:border-primary/50 hover:bg-card"
        aria-label="Lumina çalışma alanını aç"
      >
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="hidden sm:inline">Çalışma alanı</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-label="Lumina çalışma alanı">
          <section className="flex h-full w-full max-w-xl flex-col border-l border-border bg-background shadow-2xl">
            <header className="flex items-start justify-between border-b border-border px-5 py-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Lumina çalışma alanı</p>
                <h2 className="mt-1 text-xl font-semibold text-foreground">İşini düzenle, bağlamını kontrol et</h2>
                <p className="mt-1 text-sm text-muted-foreground">Projeler, kaydedilmiş çıktılar ve hafıza tercihlerin tek yerde.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label="Paneli kapat">
                <X className="h-5 w-5" />
              </button>
            </header>

            <nav className="grid grid-cols-3 border-b border-border px-3 pt-3" aria-label="Çalışma alanı bölümleri">
              {([
                ['start', 'Başla', Sparkles],
                ['projects', 'Projeler', FolderKanban],
                ['memory', 'Hafıza', Brain],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex items-center justify-center gap-2 rounded-t-xl px-3 py-3 text-sm transition ${tab === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </nav>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              {!authToken ? (
                <div className="rounded-2xl border border-border bg-card p-5 text-center">
                  <LockKeyhole className="mx-auto h-7 w-7 text-primary" />
                  <h3 className="mt-3 font-medium">Çalışma alanın sana özel</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">Projelerini, kaynaklarını ve hafıza tercihlerini cihazların arasında güvenle taşımak için giriş yap.</p>
                </div>
              ) : loading ? (
                <div className="flex h-36 items-center justify-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Çalışma alanın hazırlanıyor…</div>
              ) : tab === 'start' ? (
                <div className="space-y-4">
                  {projects[0] && (
                    <button type="button" onClick={() => { setTab('projects'); void openProject(projects[0]) }} className="w-full rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 to-transparent p-4 text-left transition hover:border-primary/45">
                      <div className="flex items-center justify-between gap-4"><div><p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">Bugünün odağı</p><p className="mt-1 font-medium text-foreground">{projects[0].name} projesine kaldığın yerden devam et</p><p className="mt-1 text-sm text-muted-foreground">Son bağlamın, çıktılarının ve proje tercihlerinin hazır.</p></div><ChevronRight className="h-5 w-5 shrink-0 text-primary" /></div>
                    </button>
                  )}
                  {isDesktop && (
                    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
                      <Cpu className="h-5 w-5 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1"><p className="font-medium">Yerel model sağlığı</p><p className="mt-1 text-sm text-muted-foreground">{ollamaStatus?.available === true || ollamaStatus?.running === true ? 'Ollama hazır. Yerel modellerin bu bilgisayarda çalışabilir.' : 'Ollama durumu kontrol ediliyor veya yerel hizmet kapalı.'}</p></div>
                      <span className={`h-2.5 w-2.5 rounded-full ${ollamaStatus?.available === true || ollamaStatus?.running === true ? 'bg-emerald-500' : 'bg-amber-500'}`} aria-label="Yerel model durumu" />
                    </div>
                  )}
                  <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                    <p className="font-medium">Bugün neyi ilerletmek istiyorsun?</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">Bir başlangıç seç. Lumina senin için doğru proje bağlamını ve çalışma talimatını hazırlar.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {quickStarts.map((item) => {
                      const Icon = item.icon
                      return (
                        <button key={item.id} type="button" disabled={saving} onClick={() => void createFromQuickStart(item)} className="group rounded-2xl border border-border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-muted disabled:opacity-60">
                          <Icon className="h-5 w-5 text-primary" />
                          <p className="mt-3 font-medium text-foreground">{item.title}</p>
                          <p className="mt-1 text-sm leading-5 text-muted-foreground">{item.description}</p>
                          <span className="mt-4 inline-flex items-center text-xs font-medium text-primary">Projeyi hazırla <ChevronRight className="ml-1 h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : tab === 'projects' ? (
                <div className="space-y-4">
                  {!selectedProject ? (
                    <>
                      <div className="flex items-center justify-between"><div><h3 className="font-medium">Projelerin</h3><p className="mt-1 text-sm text-muted-foreground">Bir proje, ilgili sohbetleri, çıktıları ve bağlamı bir arada tutar.</p></div><button type="button" onClick={() => setTab('start')} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground"><Plus className="h-3.5 w-3.5" /> Yeni</button></div>
                      {projects.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Henüz proje yok. Başla sekmesinden bir çalışma alanı oluştur.</div> : <div className="space-y-2">{projects.map((project) => <button key={project.id} type="button" onClick={() => void openProject(project)} className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-left transition hover:border-primary/35 hover:bg-muted"><span><span className="font-medium text-foreground">{project.name}</span><span className="mt-1 block line-clamp-1 text-sm text-muted-foreground">{project.description || 'Proje bağlamını ve çıktılarını düzenle'}</span></span><span className="text-xs text-muted-foreground">{readableDate(project.updated_at)}</span></button>)}</div>}
                    </>
                  ) : (
                    <div className="space-y-4">
                      <button type="button" onClick={() => setSelectedProject(null)} className="text-sm text-muted-foreground hover:text-foreground">← Tüm projeler</button>
                      <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs uppercase tracking-wider text-primary">Açık proje</p><h3 className="mt-1 text-lg font-semibold">{selectedProject.name}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{selectedProject.description || 'Bu proje için bağlam ve çıktılar tutulur.'}</p><p className="mt-3 text-xs text-muted-foreground">Hafıza: {selectedProject.memory_mode === 'project' ? 'Yalnızca bu proje' : selectedProject.memory_mode === 'global' ? 'Genel bağlam' : 'Kapalı'}</p></div>
                      <div className="rounded-2xl border border-border p-4"><p className="font-medium">Hızlı not veya araştırma çıktısı</p><input value={noteTitle} onChange={(event) => setNoteTitle(event.target.value)} placeholder="Çıktı başlığı" className="mt-3 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary" /><textarea value={noteContent} onChange={(event) => setNoteContent(event.target.value)} placeholder="Notunu, kararı veya araştırma özetini yaz…" className="mt-2 min-h-28 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary" /><input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="İsteğe bağlı kaynak bağlantısı" className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary" /><button type="button" disabled={saving || !noteTitle.trim() || !noteContent.trim()} onClick={() => void createArtifact()} className="mt-3 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Çıktıyı kaydet</button></div>
                      <div><p className="mb-2 font-medium">Kaydedilen çıktılar</p>{artifacts.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Bu projede henüz kaydedilmiş çıktı yok.</p> : <div className="space-y-2">{artifacts.map((artifact) => <article key={artifact.id} className="rounded-xl border border-border bg-card p-3"><div className="flex items-center justify-between gap-3"><p className="font-medium text-foreground">{artifact.title}</p><span className="rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground">{artifact.kind}</span></div><p className="mt-2 line-clamp-3 text-sm leading-5 text-muted-foreground">{artifact.content}</p>{artifact.source_urls?.[0] && <a href={artifact.source_urls[0]} target="_blank" rel="noreferrer" className="mt-2 block truncate text-xs text-primary hover:underline">{artifact.source_urls[0]}</a>}</article>)}</div>}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-4"><div><p className="font-medium">Hafıza kullanımı</p><p className="mt-1 text-sm leading-6 text-muted-foreground">Lumina’nın önceki bağlamı yanıtlarına ekleyip eklemeyeceğini sen belirlersin.</p></div><button type="button" onClick={() => void saveMemorySettings(!memoryEnabled)} className={`relative h-7 w-12 rounded-full transition ${memoryEnabled ? 'bg-primary' : 'bg-muted'}`} aria-label="Hafıza kullanımını değiştir"><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${memoryEnabled ? 'left-6' : 'left-1'}`} /></button></div><div className="mt-4 border-t border-border pt-4"><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Cihazlar arası devamlılık</p><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => void saveMemorySettings(memoryEnabled, 'local_first')} className={`rounded-xl border px-3 py-2 text-left text-xs ${syncMode === 'local_first' ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'}`}>Yerel öncelikli<span className="mt-1 block font-normal">Bağlamı bu bilgisayarda tut.</span></button><button type="button" onClick={() => void saveMemorySettings(memoryEnabled, 'cross_device')} className={`rounded-xl border px-3 py-2 text-left text-xs ${syncMode === 'cross_device' ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'}`}>Cihazlar arası<span className="mt-1 block font-normal">Projelerine her yerden devam et.</span></button></div></div></div>
                  <div><div className="mb-2 flex items-center justify-between"><p className="font-medium">Kaydedilmiş hafızalar</p><span className="text-xs text-muted-foreground">{memories.length} kayıt</span></div>{memories.length === 0 ? <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Henüz görüntülenecek bir hafıza yok. Lumina yalnızca kalıcı olabilecek bilgiler için hafıza önerir.</div> : <div className="space-y-2">{memories.map((memory) => <div key={memory.id || memory.memory} className="flex items-start gap-3 rounded-xl border border-border bg-card p-3"><Brain className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="text-sm leading-5 text-foreground">{memory.memory}</p><p className="mt-1 text-xs text-muted-foreground">{readableDate(memory.created_at)}</p></div><button type="button" onClick={() => void removeMemory(memory.id)} className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-destructive" aria-label="Hafızayı sil"><Trash2 className="h-4 w-4" /></button></div>)}</div>}</div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  )
}
