import React from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore } from '@/store'
import Icon from '@/components/ui/icon'
import { Building, Home, Briefcase } from 'lucide-react'

const WORKSPACES = [
  { id: 'default', name: 'Varsayılan', icon: Home },
  { id: 'work', name: 'İş & Projeler', icon: Briefcase },
  { id: 'personal', name: 'Kişisel', icon: Building },
]

export const WorkspaceSelector = () => {
  const { activeWorkspace, setActiveWorkspace } = useStore()

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="text-xs font-semibold text-muted-foreground uppercase px-1">Çalışma Alanı</div>
      <Select value={activeWorkspace || 'default'} onValueChange={setActiveWorkspace}>
        <SelectTrigger className="w-full h-9 bg-accent border-primary/15 text-xs font-medium rounded-xl">
          <SelectValue placeholder="Çalışma Alanı Seç" />
        </SelectTrigger>
        <SelectContent className="bg-background text-foreground border-primary/20">
          {WORKSPACES.map(ws => (
            <SelectItem key={ws.id} value={ws.id} className="text-xs hover:bg-accent focus:bg-accent cursor-pointer">
              <div className="flex items-center gap-2">
                <ws.icon size={12} />
                {ws.name}
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
