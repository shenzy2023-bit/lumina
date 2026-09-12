'use client'

import { useState, useEffect, useCallback } from 'react'
import { useStore } from '@/store'
import Icon from '@/components/ui/icon'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Plus, Trash2, Check, Save } from 'lucide-react'
import { toast } from 'sonner'

export const defaultPresets = [
  { id: 'default', label: 'Lumina (Standart)', desc: 'Dengeli ve çok amaçlı asistan davranışı', temp: 0.7, color: '#3b82f6' },
  { id: 'creative', label: 'Yaratıcı Mod', desc: 'Hikaye ve özgün fikir üretimi için yüksek sıcaklık', temp: 0.9, color: '#ec4899' },
  { id: 'technical', label: 'Teknik & Analitik', desc: 'Kodlama ve analiz için kesin ve kısa yanıtlar', temp: 0.2, color: '#10b981' },
  { id: 'senior_dev', label: 'Kıdemli Geliştirici', desc: 'Temiz kod, mimari standartlar ve performans odağı', temp: 0.3, color: '#8b5cf6' },
  { id: 'writer', label: 'İçerik & Metin Yazarı', desc: 'Akıcı, etkileyici Türkçe dil kullanımı', temp: 0.75, color: '#f59e0b' }
]

export default function GenerationSettings() {
  const [open, setOpen] = useState(false)
  const { temperature, setTemperature, persona, setPersona, personas, setPersonas } = useStore()

  const [isCreating, setIsCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newPrompt, setNewPrompt] = useState('')
  const [newColor, setNewColor] = useState('#8b5cf6')

  const fetchPersonas = useCallback(async () => {
    try {
      const res = await fetch('/api/personas')
      if (res.ok) {
        const data = await res.json()
        setPersonas(data)
      }
    } catch (e) {
      console.error('Personalar alınamadı:', e)
    }
  }, [setPersonas])

  useEffect(() => {
    if (open) {
      void fetchPersonas()
    }
  }, [open, fetchPersonas])

  const handleCreate = async () => {
    if (!newName.trim() || !newPrompt.trim()) {
      toast.error('İsim ve Sistem Promptu zorunludur')
      return
    }
    try {
      const res = await fetch('/api/personas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          system_prompt: newPrompt.trim(),
          color: newColor
        })
      })
      if (res.ok) {
        toast.success('Özel persona oluşturuldu')
        setIsCreating(false)
        setNewName('')
        setNewDesc('')
        setNewPrompt('')
        void fetchPersonas()
      } else {
        toast.error('Oluşturulamadı')
      }
    } catch {
      toast.error('Bağlantı hatası')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/personas/${id}`, { method: 'DELETE' })
      if (res.ok) {
        toast.success('Persona silindi')
        if (persona === id) setPersona('default')
        void fetchPersonas()
      }
    } catch {
      toast.error('Silinemedi')
    }
  }

  const activePersonaObj = personas?.find((p) => p.id === persona)
  const activePreset = defaultPresets.find((p) => p.id === persona)
  const activeColor = activePersonaObj?.color || activePreset?.color || '#3b82f6'

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-between h-9 rounded-xl border-primary/20 bg-background/50 text-xs font-medium uppercase text-muted-foreground hover:text-foreground transition-colors"
        >
          <div className="flex items-center gap-2">
            <Icon type="bot" size="xs" />
            <span>Kişilik & Sıcaklık</span>
          </div>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeColor }} />
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[520px] bg-background border-primary/20 text-foreground font-dmmono">
        <DialogHeader>
          <DialogTitle className="uppercase text-sm text-primary flex items-center gap-2">
            <Icon type="bot" size="sm" />
            Model & Kişilik Ayarları
          </DialogTitle>
          <DialogDescription className="text-xs">
            Yapay zekanın uzmanlık rolünü (Persona) ve yaratıcılık seviyesini (Sıcaklık) tek yerden belirleyin.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6 py-2">
          {/* Sıcaklık / Yaratıcılık Slider */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
            <div className="flex justify-between items-center">
              <label className="uppercase text-xs font-bold text-foreground">
                Yaratıcılık (Sıcaklık / Temperature): {temperature}
              </label>
              <span className="text-[11px] text-primary font-medium">
                {temperature <= 0.3 ? 'Analitik & Kesin' : temperature <= 0.7 ? 'Dengeli' : 'Yüksek Yaratıcılık'}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="accent-primary cursor-pointer w-full mt-1"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>0.0 (Kod & Matematik)</span>
              <span>0.5 (Genel Sohbet)</span>
              <span>1.0 (Serbest Hikaye)</span>
            </div>
          </div>

          {/* Asistan Kişilikleri */}
          <div className="flex flex-col gap-3">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Asistan Kişiliği Seç
              </h3>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsCreating(!isCreating)}
                className="h-7 text-xs border-primary/25 text-primary"
              >
                <Plus size={13} className="mr-1" /> {isCreating ? 'Vazgeç' : 'Özel Ekle'}
              </Button>
            </div>

            {/* Yeni Persona Ekleme Formu */}
            {isCreating && (
              <div className="p-3.5 rounded-xl border border-primary/30 bg-muted/40 flex flex-col gap-2.5">
                <p className="text-xs font-semibold text-primary uppercase">Yeni Özel Kişilik</p>
                <input
                  placeholder="Kişilik Adı (Örn: Kıdemli React Mimarı)"
                  className="w-full bg-background border border-input rounded-lg p-2 text-xs outline-none focus:border-primary"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <input
                  placeholder="Kısa Açıklama"
                  className="w-full bg-background border border-input rounded-lg p-2 text-xs outline-none focus:border-primary"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
                <textarea
                  rows={3}
                  placeholder="Sistem Promptu (Sen kıdemli bir React geliştiricisisin...)"
                  className="w-full bg-background border border-input rounded-lg p-2 text-xs outline-none focus:border-primary resize-none"
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                />
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">Renk:</span>
                    <input
                      type="color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      className="h-6 w-8 cursor-pointer rounded bg-transparent border-0"
                    />
                  </div>
                  <Button size="sm" onClick={handleCreate} className="h-7 text-xs">
                    <Save size={13} className="mr-1" /> Kaydet
                  </Button>
                </div>
              </div>
            )}

            {/* Hazır ve Özel Kişilik Listesi */}
            <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
              {/* Standart Şablonlar */}
              {defaultPresets.map((p) => {
                const isSelected = persona === p.id
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      setPersona(p.id)
                      setTemperature(p.temp)
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted'
                    }`}
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                        <span className="font-semibold text-xs text-foreground truncate">{p.label}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1">{p.desc}</p>
                    </div>
                    {isSelected && <Check size={16} className="text-primary shrink-0" />}
                  </div>
                )
              })}

              {/* Kullanıcı Özel Kişilikleri */}
              {personas?.map((p) => {
                const isSelected = persona === p.id
                return (
                  <div
                    key={p.id}
                    onClick={() => setPersona(p.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted'
                    }`}
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#8b5cf6' }} />
                        <span className="font-semibold text-xs text-foreground truncate">{p.name}</span>
                        <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Özel</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1">{p.description}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isSelected && <Check size={16} className="text-primary" />}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDelete(p.id)
                        }}
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                        title="Sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
