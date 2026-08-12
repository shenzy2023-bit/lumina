'use client'
import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'
import { Plus, Trash2, Edit, Save, Check } from 'lucide-react'
import { Persona } from '@/types/os'
import toast from 'react-hot-toast'

export default function PersonaDialog() {
  const [open, setOpen] = useState(false)
  const { persona, setPersona, personas, setPersonas, authToken } = useStore()
  
  const [isCreating, setIsCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newPrompt, setNewPrompt] = useState('')
  const [newColor, setNewColor] = useState('#4ade80')

  const fetchPersonas = async () => {
    try {
      const res = await fetch('/api/personas')
      if (res.ok) {
        const data = await res.json()
        setPersonas(data)
      }
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    if (open) {
      fetchPersonas()
    }
  }, [open])

  const handleCreate = async () => {
    if (!newName || !newPrompt) {
      toast.error('İsim ve Sistem Promptu zorunludur')
      return
    }
    try {
      const res = await fetch('/api/personas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          system_prompt: newPrompt,
          color: newColor
        })
      })
      if (res.ok) {
        toast.success('Persona oluşturuldu')
        setIsCreating(false)
        setNewName('')
        setNewDesc('')
        setNewPrompt('')
        fetchPersonas()
      }
    } catch (e) {
      toast.error('Oluşturulamadı')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/personas/${id}`, { method: 'DELETE' })
      if (res.ok) {
        toast.success('Persona silindi')
        if (persona === id) setPersona('default')
        fetchPersonas()
      }
    } catch (e) {
      toast.error('Silinemedi')
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-primary/15 bg-accent p-3 uppercase hover:bg-accent/80 transition-colors">
          <p className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-primary">
            <span style={{ color: personas.find(p => p.id === persona)?.color || '#fff' }}>●</span>
            Asistan Kişiliği
          </p>
        </div>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[500px] bg-primaryAccent text-primary">
        <DialogHeader>
          <DialogTitle>Asistan Kişilikleri (Personas)</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 mt-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold">Mevcut Kişilikler</h3>
            <Button size="sm" variant="outline" onClick={() => setIsCreating(!isCreating)}>
              <Plus size={16} className="mr-1" /> Yeni Ekle
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <div 
              className={`p-3 rounded-xl border cursor-pointer transition-colors ${persona === 'default' ? 'border-primary bg-primary/10' : 'border-primary/10 hover:border-primary/50'}`}
              onClick={() => setPersona('default')}
            >
              <div className="flex justify-between items-center">
                <span className="font-bold flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-white"></span>
                  Lumina (Standart)
                </span>
                {persona === 'default' && <Check size={16} className="text-primary" />}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Standart çok amaçlı yapay zeka asistanı.</p>
            </div>

            {personas.map((p) => (
              <div 
                key={p.id}
                className={`p-3 rounded-xl border cursor-pointer transition-colors ${persona === p.id ? 'border-primary bg-primary/10' : 'border-primary/10 hover:border-primary/50'}`}
                onClick={() => setPersona(p.id)}
              >
                <div className="flex justify-between items-center">
                  <span className="font-bold flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.color }}></span>
                    {p.name}
                  </span>
                  <div className="flex items-center gap-2">
                    {persona === p.id && <Check size={16} className="text-primary" />}
                    <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }} className="h-6 w-6 text-red-500 hover:text-red-400">
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{p.description}</p>
              </div>
            ))}
          </div>

          {isCreating && (
            <div className="mt-4 p-4 rounded-xl border border-primary/20 bg-accent/30 flex flex-col gap-3">
              <h4 className="text-sm font-semibold mb-2">Yeni Kişilik Oluştur</h4>
              <input 
                placeholder="İsim (örn: Code Ninja)" 
                className="w-full bg-transparent border-b border-primary/20 p-2 text-sm outline-none focus:border-primary"
                value={newName} onChange={e => setNewName(e.target.value)}
              />
              <input 
                placeholder="Kısa Açıklama" 
                className="w-full bg-transparent border-b border-primary/20 p-2 text-sm outline-none focus:border-primary"
                value={newDesc} onChange={e => setNewDesc(e.target.value)}
              />
              <textarea 
                placeholder="Sistem Promptu (Sen bir uzmansın...)" 
                className="w-full bg-transparent border border-primary/20 rounded p-2 text-sm outline-none focus:border-primary h-24 resize-none"
                value={newPrompt} onChange={e => setNewPrompt(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <span className="text-xs">Tema Rengi:</span>
                <input type="color" value={newColor} onChange={e => setNewColor(e.target.value)} className="bg-transparent" />
              </div>
              <div className="flex justify-end gap-2 mt-2">
                <Button size="sm" variant="ghost" onClick={() => setIsCreating(false)}>İptal</Button>
                <Button size="sm" onClick={handleCreate}>
                  <Save size={16} className="mr-1" /> Kaydet
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
