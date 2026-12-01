'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  Activity,
  ArrowLeft,
  Box,
  CheckCircle2,
  Cloud,
  Database,
  KeyRound,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  Users
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { clearAdminKey, getAdminKey } from '@/lib/adminSession'

export default function AdminPage() {
  const router = useRouter()
  const [adminKey, setAdminKey] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const fetchMetrics = async (key: string) => {
    const trimmedKey = key.trim()
    if (!trimmedKey) {
      setError('Devam etmek için yönetici anahtarınızı girin.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/metrics', {
        headers: {
          'X-Admin-Key': trimmedKey
        }
      })
      if (!res.ok) {
        throw new Error('Yönetici anahtarı geçersiz veya sunucuya ulaşılamadı.')
      }
      const data = await res.json()
      setMetrics(data)
      setIsAuthenticated(true)
      setAdminKey(trimmedKey)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
      setIsAuthenticated(false)
      setMetrics(null)
      clearAdminKey()
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // Anahtar yalnızca bellek içinde tutulduğu için sayfa yenilendiğinde
    // kullanıcıdan yeniden istenir (kalıcı depo yok).
    const inMemoryKey = getAdminKey()
    if (inMemoryKey) {
      setAdminKey(inMemoryKey)
      void fetchMetrics(inMemoryKey)
    }
  }, [])

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault()
    void fetchMetrics(adminKey)
  }

  const handleLogout = () => {
    setIsAuthenticated(false)
    setAdminKey('')
    setMetrics(null)
    setError('')
    clearAdminKey()
  }

  const metricCards = [
    {
      icon: <Users className="h-5 w-5" />,
      title: 'Aktif kullanıcılar',
      description: 'Şu anda bağlı kullanıcılar',
      value: metrics?.active_users as number,
      tone: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/20'
    },
    {
      icon: <Activity className="h-5 w-5" />,
      title: 'Toplam oturum',
      description: 'Platformdaki sohbet oturumları',
      value: metrics?.total_sessions as number,
      tone: 'text-sky-300 bg-sky-400/10 border-sky-400/20'
    },
    {
      icon: <Box className="h-5 w-5" />,
      title: 'Yüklü modeller',
      description: 'Kullanıma hazır toplam model',
      value: metrics?.total_models_loaded as number,
      tone: 'text-violet-300 bg-violet-400/10 border-violet-400/20'
    },
    {
      icon: <Cloud className="h-5 w-5" />,
      title: 'Bulut modelleri',
      description: 'Harici sağlayıcılardan gelenler',
      value: metrics?.cloud_models as number,
      tone: 'text-brand bg-brand/10 border-brand/20'
    },
    {
      icon: <Server className="h-5 w-5" />,
      title: 'Yerel modeller',
      description: 'Bu sunucuda çalışanlar',
      value: metrics?.local_models as number,
      tone: 'text-amber-300 bg-amber-400/10 border-amber-400/20'
    }
  ]

  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-background text-white">
      <div
        className="lumina-grid pointer-events-none absolute inset-0 opacity-50"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-40 -top-40 h-96 w-96 rounded-full bg-brand/10 blur-3xl"
        aria-hidden="true"
      />

      <header className="safe-area-top relative z-10 border-b border-white/[0.08] bg-background/70 px-4 backdrop-blur-xl sm:px-6 lg:px-10">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push('/')}
              className="touch-target shrink-0 rounded-xl text-muted hover:bg-white/[0.06] hover:text-white"
              aria-label="Sohbete dön"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
                  <Server className="h-4 w-4" />
                </span>
                <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">
                  Lumina yönetim merkezi
                </h1>
              </div>
              <p className="mt-1 hidden text-xs text-muted sm:block">
                Platform durumunu ve model kaynaklarını tek yerden izleyin.
              </p>
            </div>
          </div>

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-1.5 text-xs text-emerald-200 sm:flex">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Oturum açık
              </div>
              <Button
                variant="outline"
                onClick={handleLogout}
                className="touch-target rounded-xl border-white/[0.12] bg-white/[0.02] px-3 text-xs text-secondary hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Çıkış yap</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-muted">
              <ShieldCheck className="h-4 w-4 text-brand" />
              Yetkili alan
            </div>
          )}
        </div>
      </header>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
        <div className="mb-8 max-w-2xl">
          <p className="lumina-label mb-3 text-brand/90">Sistem özeti</p>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Kontrol sizde.
          </h2>
          <p className="mt-3 text-sm leading-6 text-secondary sm:text-base">
            Yönetim anahtarınızla doğrulandıktan sonra aktif kullanıcıları,
            oturumları ve model dağılımını görüntüleyebilirsiniz.
          </p>
        </div>

        {!isAuthenticated ? (
          <section className="lumina-card mx-auto max-w-xl p-6 sm:p-8">
            <div className="mb-6 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white">
                  Yönetici doğrulaması
                </h3>
                <p className="mt-1 text-sm leading-5 text-secondary">
                  Anahtarınız yalnızca doğrulama isteğinin header’ında
                  kullanılır.
                </p>
              </div>
            </div>
            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-2">
                <label
                  className="text-sm font-medium text-white"
                  htmlFor="admin-key"
                >
                  Admin Secret Key
                </label>
                <input
                  id="admin-key"
                  type="password"
                  value={adminKey}
                  onChange={(e) => setAdminKey(e.target.value)}
                  className="h-12 w-full rounded-xl border border-white/[0.12] bg-background/80 px-4 text-sm text-white outline-none transition-colors placeholder:text-muted focus:border-brand/70 focus:ring-2 focus:ring-brand/20"
                  placeholder="Yönetici anahtarınızı girin"
                  autoComplete="current-password"
                  required
                />
              </div>
              {error && (
                <p
                  className="rounded-xl border border-red-400/20 bg-red-400/[0.08] px-4 py-3 text-sm leading-5 text-red-200"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <Button
                type="submit"
                className="h-12 w-full rounded-xl bg-brand font-semibold text-white shadow-lg shadow-brand/20 hover:bg-brand/90"
                disabled={loading}
              >
                {loading ? 'Doğrulanıyor...' : 'Yönetim merkezine gir'}
              </Button>
            </form>
          </section>
        ) : (
          <section>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-white">
                  Platform metrikleri
                </h3>
                <p className="mt-1 text-sm text-muted">Anlık sunucu görünümü</p>
              </div>
              <Button
                variant="outline"
                onClick={() => void fetchMetrics(adminKey)}
                disabled={loading}
                className="touch-target rounded-xl border-white/[0.12] bg-white/[0.02] text-secondary hover:border-brand/30 hover:bg-brand/[0.08] hover:text-white"
              >
                <RefreshCw
                  className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
                />
                Yenile
              </Button>
            </div>
            {error && (
              <p
                className="mb-5 rounded-xl border border-red-400/20 bg-red-400/[0.08] px-4 py-3 text-sm text-red-200"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {metricCards.map((card) => (
                <MetricCard
                  key={card.title}
                  {...card}
                  value={card.value || 0}
                />
              ))}
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="lumina-card flex items-start gap-4 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-muted">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    Veri ve model görünümü
                  </p>
                  <p className="mt-1 text-sm leading-6 text-secondary">
                    Bu panel yalnızca mevcut API metriklerini gösterir; gizli
                    anahtar değerleri arayüzde görüntülenmez.
                  </p>
                </div>
              </div>
              <div className="lumina-card flex items-start gap-4 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">
                    Güvenli yönetim oturumu
                  </p>
                  <p className="mt-1 text-sm leading-6 text-secondary">
                    Oturumu bitirdiğinizde yerel yönetici anahtarı silinir.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

function MetricCard({
  icon,
  title,
  description,
  value,
  tone
}: {
  icon: ReactNode
  title: string
  description: string
  value: string | number
  tone: string
}) {
  return (
    <article className="lumina-card lumina-card-interactive p-5">
      <div className="flex items-start justify-between gap-3">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl border ${tone}`}
        >
          {icon}
        </div>
        <span className="font-dmmono text-[10px] uppercase tracking-[0.16em] text-muted">
          live
        </span>
      </div>
      <p className="mt-5 text-sm font-medium text-secondary">{title}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
      <p className="mt-4 text-4xl font-semibold tracking-tight text-white">
        {value}
      </p>
    </article>
  )
}
