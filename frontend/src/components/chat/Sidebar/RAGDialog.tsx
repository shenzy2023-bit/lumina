'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { BookOpen, Upload, Trash2, FileText, Loader2, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { useStore } from '@/store'
import { useAuth } from '@/hooks/useAuth'

interface Document {
  doc_id: string
  filename: string
  chunk_count: number
  char_count: number
  user_id: string
}

export default function RAGDialog() {
  const [open, setOpen] = useState(false)
  const [docs, setDocs] = useState<Document[]>([])
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { isRag, setIsRag, activeWorkspace, authToken } = useStore()
  const { user } = useAuth()
  const userId = user?.id || 'default_user'

  const getHeaders = useCallback(() => {
    const headers: Record<string, string> = {
      'X-Workspace-ID': activeWorkspace || 'default'
    }
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`
    return headers
  }, [activeWorkspace, authToken])

  const fetchDocs = useCallback(async () => {
    try {
      const res = await fetch(`/api/rag/documents?user_id=${encodeURIComponent(userId)}`, {
        headers: getHeaders()
      })
      const data = await res.json()
      setDocs(data.documents || [])
    } catch {
      // Silently ignore
    }
  }, [userId, getHeaders])

  useEffect(() => {
    if (open) fetchDocs()
  }, [open, fetchDocs])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const allowedExts = ['.pdf', '.txt', '.md', '.py', '.js', '.ts', '.tsx', '.jsx', '.html', '.csv', '.json', '.xml']
    const hasValidExt = allowedExts.some(ext => file.name.toLowerCase().endsWith(ext))
    if (!hasValidExt) {
      toast.error('Desteklenmeyen dosya türü. PDF, TXT, MD, kod dosyaları destekleniyor.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Dosya çok büyük (maks 10MB).')
      return
    }

    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('user_id', userId)

      const res = await fetch('/api/rag/upload', {
        method: 'POST',
        headers: getHeaders(),
        body: formData
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Upload failed')

      toast.success(`✅ "${file.name}" — ${data.chunks} parçaya bölündü ve indexlendi.`)
      await fetchDocs()
    } catch (err) {
      toast.error(`Yükleme hatası: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDelete = async (docId: string, filename: string) => {
    try {
      const res = await fetch(`/api/rag/documents/${docId}?user_id=${encodeURIComponent(userId)}`, { 
        method: 'DELETE',
        headers: getHeaders()
      })
      if (!res.ok) throw new Error('Silme başarısız')
      toast.success(`"${filename}" silindi.`)
      setDocs(prev => prev.filter(d => d.doc_id !== docId))
    } catch {
      toast.error('Silme hatası')
    }
  }

  const formatSize = (chars: number) => {
    if (chars > 1000) return `~${(chars / 1000).toFixed(0)}K karakter`
    return `${chars} karakter`
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-primary/15 bg-accent p-3 uppercase hover:bg-accent/80 transition-colors">
          <p className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-primary">
            <BookOpen size={12} />
            Bilgi Tabanı (RAG)
          </p>
          {docs.length > 0 && (
            <span className="text-[10px] font-bold bg-primary text-primaryAccent px-1.5 py-0.5 rounded-full">
              {docs.length}
            </span>
          )}
        </div>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[500px] bg-primaryAccent text-primary">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen size={16} />
            Bilgi Tabanı (RAG)
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          {/* RAG Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-primary/15 bg-accent p-3">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-primary flex items-center gap-2">
                <CheckCircle2 size={14} />
                RAG Modunu Aktif Et
              </span>
              <span className="text-xs text-muted-foreground mt-0.5">
                Sohbette bilgi tabanındaki dokümanlar otomatik aranır.
              </span>
            </div>
            <Button
              variant={isRag ? 'default' : 'outline'}
              size="sm"
              onClick={() => setIsRag(!isRag)}
              className={isRag ? 'bg-primary text-primaryAccent' : ''}
            >
              {isRag ? 'Açık' : 'Kapalı'}
            </Button>
          </div>

          {/* Upload */}
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-primary/15 pb-2">
              Doküman Yükle
            </h3>
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleUpload}
              className="hidden"
              accept=".pdf,.txt,.md,.py,.js,.ts,.tsx,.jsx,.html,.csv,.json,.xml"
            />
            <Button
              variant="outline"
              className="w-full border-dashed border-primary/30 hover:bg-primary/5 flex items-center gap-2"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? (
                <><Loader2 size={14} className="animate-spin" /> Yükleniyor...</>
              ) : (
                <><Upload size={14} /> PDF, TXT, MD, Kod Dosyası Yükle</>
              )}
            </Button>
            <p className="text-[10px] text-muted-foreground text-center">
              Maks 10MB · Desteklenen: PDF, TXT, MD, PY, JS, TS, HTML, CSV, JSON
            </p>
          </div>

          {/* Document List */}
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-primary/15 pb-2">
              Yüklü Dokümanlar ({docs.length})
            </h3>
            {docs.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground/60 text-xs">
                Henüz doküman yüklenmedi.
                <br />Bir dosya yükleyerek bilgi tabanını oluşturun.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {docs.map(doc => (
                  <div
                    key={doc.doc_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-primary/10 bg-accent/50 p-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={14} className="text-primary shrink-0" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium text-primary truncate max-w-[220px]">
                          {doc.filename}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {doc.chunk_count} parça · {formatSize(doc.char_count)}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDelete(doc.doc_id, doc.filename)}
                      className="shrink-0 p-1 rounded hover:bg-red-500/10 hover:text-red-400 text-muted-foreground transition-colors"
                      title="Sil"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
