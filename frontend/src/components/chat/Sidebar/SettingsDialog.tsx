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
import Icon from '@/components/ui/icon'
import { toast } from 'sonner'
import { useAuth } from '@/hooks/useAuth'

export default function SettingsDialog() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [settings, setSettings] = useState({
    models_dir: '',
    airllm_threshold: 4.0,
    gemini_api_key: '',
    browser_use_gemini_api_key: '',
    browser_use_cloud_api_key: '',
    groq_api_key: '',
    anthropic_api_key: '',
    openrouter_api_key: ''

  })
  const [configured, setConfigured] = useState({
    gemini_api_key: false,
    browser_use_gemini_api_key: false,
    browser_use_cloud_api_key: false,
    groq_api_key: false,
    anthropic_api_key: false,
    openrouter_api_key: false
  })
  useEffect(() => {
    if (open) {
      fetch('/api/settings', {
        headers: { 'X-Admin-Key': localStorage.getItem('lumina_admin_key') || '' }
      })
        .then(res => res.json())
        .then(data => {
          setSettings(prev => ({
            ...prev,
            models_dir: data.models_dir ?? prev.models_dir,
            airllm_threshold: data.airllm_threshold ?? prev.airllm_threshold
          }))
          setConfigured({
            gemini_api_key: Boolean(data.gemini_api_key_configured),
            browser_use_gemini_api_key: Boolean(data.browser_use_gemini_api_key_configured),
            browser_use_cloud_api_key: Boolean(data.browser_use_cloud_api_key_configured),
            groq_api_key: Boolean(data.groq_api_key_configured),
            anthropic_api_key: Boolean(data.anthropic_api_key_configured),
            openrouter_api_key: Boolean(data.openrouter_api_key_configured)
          })
        })
        .catch(err => toast.error('Failed to load settings'))
    }
  }, [open])

  const handleSave = async () => {
    setLoading(true)
    try {
      const adminKey = localStorage.getItem('lumina_admin_key')
      if (!adminKey) throw new Error('Admin key required')
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Key': adminKey
        },
        body: JSON.stringify({
          ...settings,
          airllm_threshold: Number(settings.airllm_threshold)
        })
      })
      
      if (!res.ok) throw new Error('Failed to save')
      
      toast.success('Settings saved successfully!')
      setOpen(false)
      // Sayfayı yenileyerek yeni modellerin listeye yüklenmesini sağla
      window.location.reload()
    } catch (err) {
      toast.error('Failed to save settings')
    } finally {
      setLoading(false)
    }
  }

  // Only allow admin email to see and use the settings dialog
  if (user?.email !== 'omerefealgac09@gmail.com') {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-primary/15 bg-accent p-3 uppercase hover:bg-accent/80 transition-colors">
          <p className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-primary">
            <Icon type="edit" size="xxs" /> SETTINGS
          </p>
        </div>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] bg-primaryAccent text-primary">
        <DialogHeader>
          <DialogTitle>System Settings</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-4 max-h-[50vh] overflow-y-auto px-2 pb-6">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Models Directory</label>
            <input
              type="text"
              value={settings.models_dir}
              onChange={(e) => setSettings({ ...settings, models_dir: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">AirLLM Threshold (GB)</label>
            <input
              type="number"
              step="0.1"
              value={settings.airllm_threshold}
              onChange={(e) => setSettings({ ...settings, airllm_threshold: parseFloat(e.target.value) || 0 })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Gemini API Key (Comma-separated for multiple keys)</label>
            <input
              type="password"
              placeholder={configured.gemini_api_key ? "Zaten yapılandırıldı; değiştirmek için yeni anahtar girin" : "key1, key2, key3..."}
              value={settings.gemini_api_key}
              onChange={(e) => setSettings({ ...settings, gemini_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Browser-Use Gemini API Key</label>
            <input
              type="password"
              placeholder="Sadece Browser-Use için ayrı anahtar (İsteğe bağlı)"
              value={settings.browser_use_gemini_api_key}
              onChange={(e) => setSettings({ ...settings, browser_use_gemini_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Browser-Use Cloud API Key (Anti-Captcha)</label>
            <input
              type="password"
              placeholder="PerimeterX/Cloudflare Atlamak İçin (İsteğe bağlı)"
              value={settings.browser_use_cloud_api_key}
              onChange={(e) => setSettings({ ...settings, browser_use_cloud_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Groq API Key (Comma-separated for multiple keys)</label>
            <input
              type="password"
              placeholder={configured.openrouter_api_key ? "Zaten yapılandırıldı; değiştirmek için yeni anahtar girin" : "key1, key2, key3..."}
              value={settings.groq_api_key}
              onChange={(e) => setSettings({ ...settings, groq_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">Anthropic API Key (Comma-separated for multiple keys)</label>
            <input
              type="password"
              placeholder="key1, key2, key3..."
              value={settings.anthropic_api_key}
              onChange={(e) => setSettings({ ...settings, anthropic_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium uppercase text-primary">OpenRouter API Key (Comma-separated for multiple keys)</label>
            <input
              type="password"
              placeholder="key1, key2, key3..."
              value={settings.openrouter_api_key}
              onChange={(e) => setSettings({ ...settings, openrouter_api_key: e.target.value })}
              className="flex h-9 w-full rounded-xl border border-primary/15 bg-accent p-3 text-xs font-medium text-primary placeholder:text-muted/50"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={loading} className="bg-primary text-primaryAccent">
            {loading ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
