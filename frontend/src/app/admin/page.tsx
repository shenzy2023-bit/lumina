'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Server, Users, Box, Cloud, Activity } from 'lucide-react'

export default function AdminPage() {
  const router = useRouter()
  const [adminKey, setAdminKey] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const savedKey = localStorage.getItem('lumina_admin_key')
    if (savedKey) {
      setAdminKey(savedKey)
      fetchMetrics(savedKey)
    }
  }, [])

  const fetchMetrics = async (key: string) => {
    setLoading(true)
    setError('')
    try {
      // In a real environment, BACKEND_URL would be dynamic.
      // Assuming frontend proxy handles /api correctly:
      const res = await fetch('/api/admin/metrics', {
        headers: {
          'X-Admin-Key': key
        }
      })
      if (!res.ok) {
        throw new Error('Yetkisiz erişim veya sunucu hatası (401)')
      }
      const data = await res.json()
      setMetrics(data)
      setIsAuthenticated(true)
      localStorage.setItem('lumina_admin_key', key)
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(String(err))
      }
      setIsAuthenticated(false)
      localStorage.removeItem('lumina_admin_key')
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault()
    fetchMetrics(adminKey)
  }

  const handleLogout = () => {
    setIsAuthenticated(false)
    setAdminKey('')
    setMetrics(null)
    localStorage.removeItem('lumina_admin_key')
  }

  return (
    <div className="min-h-screen bg-neutral-900 text-white p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => router.push('/')}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Server className="w-6 h-6 text-indigo-400" />
              Lumina Admin Panel
            </h1>
          </div>
          {isAuthenticated && (
            <Button variant="outline" onClick={handleLogout} className="border-red-500/20 text-red-400 hover:bg-red-500/10 hover:text-red-300">
              Çıkış Yap
            </Button>
          )}
        </div>

        {!isAuthenticated ? (
          <div className="bg-neutral-800 border border-neutral-700 rounded-xl p-8 max-w-md mx-auto mt-20">
            <h2 className="text-xl font-semibold mb-6 text-center">Yönetici Girişi</h2>
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm text-neutral-400">Admin Secret Key</label>
                <input
                  type="password"
                  value={adminKey}
                  onChange={(e) => setAdminKey(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-md p-2.5 text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  placeholder="Yönetici şifrenizi girin..."
                  required
                />
              </div>
              {error && <p className="text-red-400 text-sm">{error}</p>}
              <Button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700" disabled={loading}>
                {loading ? 'Doğrulanıyor...' : 'Giriş Yap'}
              </Button>
            </form>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-8">
            <MetricCard
              icon={<Users className="w-6 h-6 text-emerald-400" />}
              title="Aktif Kullanıcılar"
              value={(metrics?.active_users as number) || 0}
            />
            <MetricCard
              icon={<Activity className="w-6 h-6 text-blue-400" />}
              title="Toplam Oturum"
              value={(metrics?.total_sessions as number) || 0}
            />
            <MetricCard
              icon={<Box className="w-6 h-6 text-purple-400" />}
              title="Yüklü Modeller"
              value={(metrics?.total_models_loaded as number) || 0}
            />
            <MetricCard
              icon={<Cloud className="w-6 h-6 text-sky-400" />}
              title="Bulut (Cloud) Modelleri"
              value={(metrics?.cloud_models as number) || 0}
            />
            <MetricCard
              icon={<Server className="w-6 h-6 text-orange-400" />}
              title="Yerel (Local) Modeller"
              value={(metrics?.local_models as number) || 0}
            />
          </div>
        )}
      </div>
    </div>
  )
}

function MetricCard({ icon, title, value }: { icon: React.ReactNode, title: string, value: string | number }) {
  return (
    <div className="bg-neutral-800 border border-neutral-700 rounded-xl p-6 flex flex-col gap-4 shadow-lg hover:border-neutral-600 transition-colors">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-neutral-900 rounded-lg shrink-0">
          {icon}
        </div>
        <h3 className="text-neutral-300 font-medium">{title}</h3>
      </div>
      <div className="text-4xl font-bold text-white tracking-tight">{value}</div>
    </div>
  )
}
