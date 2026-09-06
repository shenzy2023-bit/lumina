import React from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useStore } from '@/store'
import { Home, Sparkles, Plus, FolderKanban } from 'lucide-react'

export const WorkspaceSelector = () => {
  const {
    activeWorkspace,
    workspaceProjects,
    setActiveProject,
    setActiveWorkspace,
    setIsWorkspaceHubOpen
  } = useStore()

  const handleValueChange = (value: string) => {
    if (value === '__new__') {
      setIsWorkspaceHubOpen(true)
      return
    }

    if (value === 'default') {
      setActiveProject(null)
      setActiveWorkspace('default')
      return
    }

    const found = workspaceProjects.find((p) => p.id === value)
    if (found) {
      setActiveProject(found)
    } else {
      setActiveWorkspace(value)
    }
  }

  return (
    <div className="w-full flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-muted-foreground uppercase">Çalışma Alanı</span>
        <button
          type="button"
          onClick={() => setIsWorkspaceHubOpen(true)}
          className="text-[11px] text-primary hover:text-primary/80 flex items-center gap-1 transition-colors"
          title="Çalışma alanlarını ve çıktıları yönet"
        >
          <Sparkles size={11} />
          <span>Yönet</span>
        </button>
      </div>

      <Select value={activeWorkspace || 'default'} onValueChange={handleValueChange}>
        <SelectTrigger className="w-full h-9 bg-accent border-primary/15 text-xs font-medium rounded-xl truncate">
          <SelectValue placeholder="Çalışma Alanı Seç" />
        </SelectTrigger>
        <SelectContent className="bg-background text-foreground border-primary/20">
          <SelectItem value="default" className="text-xs hover:bg-accent focus:bg-accent cursor-pointer">
            <div className="flex items-center gap-2">
              <Home size={12} className="text-primary" />
              <span>Varsayılan Alan</span>
            </div>
          </SelectItem>

          {workspaceProjects.map((project) => (
            <SelectItem key={project.id} value={project.id} className="text-xs hover:bg-accent focus:bg-accent cursor-pointer">
              <div className="flex items-center gap-2">
                <FolderKanban size={12} className="text-primary" />
                <span className="truncate max-w-[170px]">{project.name}</span>
              </div>
            </SelectItem>
          ))}

          <SelectItem value="__new__" className="text-xs text-primary font-medium hover:bg-primary/10 focus:bg-primary/10 cursor-pointer border-t border-border mt-1 pt-1">
            <div className="flex items-center gap-2">
              <Plus size={12} />
              <span>+ Yeni Çalışma Alanı</span>
            </div>
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}
