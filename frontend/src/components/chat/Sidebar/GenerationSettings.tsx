'use client'

import { useState } from 'react'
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

export const personas = [
  { id: 'default', label: 'Varsayılan', desc: 'Standart asistan davranışı', temp: 0.7, prompt: '' },
  { id: 'creative', label: 'Yaratıcı Mod', desc: 'Hikaye ve fikir üretimi için yüksek sıcaklık', temp: 0.9, prompt: 'Sen yaratıcı, sınırları zorlayan, özgün fikirler üreten bir yapay zekasın. Hayal gücünü kullan.' },
  { id: 'technical', label: 'Teknik Mod', desc: 'Kodlama ve analiz için düşük sıcaklık', temp: 0.2, prompt: 'Sen analitik düşünen, sadece doğrulanmış kesin bilgiler veren, kısa ve öz konuşan bir teknik uzmansın.' },
  { id: 'senior_python', label: 'Kıdemli Python Geliştirici', desc: 'Sadece Python kodları ve PEP8 standartları', temp: 0.3, prompt: 'Sen 10+ yıllık deneyime sahip bir Kıdemli Python Geliştiricisisin. Kodların PEP8 standartlarına uygun, modüler ve performanslı olmalı. Türkçe açıkla ama terimleri İngilizce bırak.' },
  { id: 'social_media', label: 'Sosyal Medya Uzmanı', desc: 'Viral metinler, bol emoji ve hashtag', temp: 0.8, prompt: 'Sen bir sosyal medya stratejisti ve metin yazarısın. Üreteceğin içerikler viral olmaya yatkın, dikkat çekici (hook barındıran), emojili ve hashtagli olmalı.' }
]

export default function GenerationSettings() {
  const [open, setOpen] = useState(false)
  const { temperature, setTemperature, persona, setPersona } = useStore()

  const handlePersonaSelect = (p: typeof personas[0]) => {
    setPersona(p.id)
    setTemperature(p.temp)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start gap-2 h-9 rounded-xl border-primary/20 bg-background/50 text-xs font-medium uppercase text-muted-foreground hover:text-foreground"
        >
          <Icon type="bot" size="xs" />
          Persona & Temp
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md bg-background border-primary/20 text-foreground font-dmmono">
        <DialogHeader>
          <DialogTitle className="uppercase text-sm text-primary flex items-center gap-2">
            <Icon type="bot" size="sm" /> 
            Üretim Ayarları
          </DialogTitle>
          <DialogDescription className="text-xs">
            Modelin davranışını (Persona) ve yaratıcılık seviyesini (Sıcaklık) ayarlayın.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6 py-4">
          <div className="flex flex-col gap-3">
            <label className="uppercase text-xs font-bold text-muted-foreground">Sıcaklık (Temperature): {temperature}</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              className="w-full h-2 bg-accent rounded-lg appearance-none cursor-pointer"
            />
            <span className="text-[10px] text-muted-foreground">
              0: Kesin & Analitik (Kod) | 1: Yaratıcı & Özgür (Hikaye)
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <label className="uppercase text-xs font-bold text-muted-foreground">Hazır Personalar</label>
            <div className="grid grid-cols-1 gap-2">
              {personas.map(p => (
                <button
                  key={p.id}
                  onClick={() => handlePersonaSelect(p)}
                  className={`flex flex-col p-2 text-left rounded-lg border transition-all ${persona === p.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'}`}
                >
                  <span className="text-xs font-bold uppercase">{p.label}</span>
                  <span className="text-[10px] text-muted-foreground mt-1">{p.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
