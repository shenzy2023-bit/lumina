'use client'

import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole, ArrowRight, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const getFriendlyErrorMessage = (errorMsg: string) => {
    if (errorMsg.includes('Invalid login credentials')) {
      return "Hatalı e-posta veya şifre. Hesabınız yoksa önce 'Kayıt Ol' seçeneğini kullanın."
    }
    if (errorMsg.includes('email rate limit exceeded')) {
      return 'Çok fazla kayıt isteği gönderildi. Lütfen daha sonra tekrar deneyin.'
    }
    if (errorMsg.includes('User already registered')) {
      return 'Bu e-posta adresi zaten kayıtlı. Giriş yapmayı deneyin.'
    }
    return errorMsg
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    })
    if (error) {
      setError(getFriendlyErrorMessage(error.message))
    } else {
      router.push('/')
    }
    setLoading(false)
  }

  const handleSignUp = async () => {
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.signUp({ email, password })
    if (error) {
      setError(getFriendlyErrorMessage(error.message))
    } else {
      setError(
        'Kayıt başarılı. E-posta adresinizi doğruladıktan sonra giriş yapabilirsiniz.'
      )
    }
    setLoading(false)
  }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background px-4 py-8 text-white sm:px-6">
      <div
        className="lumina-grid pointer-events-none absolute inset-0 opacity-60"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-32 -top-32 h-80 w-80 rounded-full bg-brand/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-white/[0.03] blur-3xl"
        aria-hidden="true"
      />

      <section className="bg-surface/90 relative z-10 grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/[0.1] shadow-2xl shadow-black/40 backdrop-blur-xl lg:grid-cols-[0.9fr_1.1fr]">
        <div className="via-surface/80 hidden flex-col justify-between border-r border-white/[0.08] bg-gradient-to-br from-brand/[0.16] to-background p-10 lg:flex xl:p-14">
          <div>
            <div className="mb-10 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-white shadow-lg shadow-brand/20">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-dmmono text-sm font-semibold uppercase tracking-[0.24em] text-white">
                Lumina Cloud
              </span>
            </div>
            <p className="lumina-label mb-4 text-brand/90">AI çalışma alanı</p>
            <h1 className="max-w-md text-4xl font-semibold leading-tight tracking-tight text-white xl:text-5xl">
              Fikirlerinizi netleştiren sakin ve güçlü bir çalışma alanı.
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-secondary">
              Modellerinizi, sohbetlerinizi ve üretim araçlarınızı tek bir
              odaklanmış deneyimde bir araya getirin.
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm text-muted">
            <span
              className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.7)]"
              aria-hidden="true"
            />
            Güvenli çalışma alanınıza hazır
          </div>
        </div>

        <div className="p-6 sm:p-10 lg:p-12 xl:p-14">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand text-white shadow-lg shadow-brand/20">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-dmmono text-sm font-semibold uppercase tracking-[0.2em] text-white">
              Lumina Cloud
            </span>
          </div>

          <div className="mb-8">
            <p className="lumina-label mb-3 text-brand/90">Hoş geldiniz</p>
            <h2 className="text-3xl font-semibold tracking-tight text-white">
              Çalışma alanınıza giriş yapın
            </h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-secondary">
              Sohbetlerinize ve kişisel AI araçlarınıza devam etmek için
              bilgilerinizi girin.
            </p>
          </div>

          {error && (
            <div
              className="mb-6 rounded-2xl border border-brand/30 bg-brand/[0.09] px-4 py-3 text-sm leading-6 text-orange-100"
              role="alert"
            >
              {error}
            </div>
          )}

          <form className="space-y-5" onSubmit={handleLogin}>
            <div className="space-y-2">
              <label
                className="text-sm font-medium text-white"
                htmlFor="login-email"
              >
                E-posta adresi
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                className="h-12 w-full rounded-xl border border-white/[0.12] bg-background/80 px-4 text-sm text-white outline-none transition-colors placeholder:text-muted focus:border-brand/70 focus:bg-background focus:ring-2 focus:ring-brand/20"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@eposta.com"
                required
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label
                  className="text-sm font-medium text-white"
                  htmlFor="login-password"
                >
                  Şifre
                </label>
                <span className="text-xs text-muted">Güvenli bağlantı</span>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="h-12 w-full rounded-xl border border-white/[0.12] bg-background/80 px-4 pr-12 text-sm text-white outline-none transition-colors placeholder:text-muted focus:border-brand/70 focus:bg-background focus:ring-2 focus:ring-brand/20"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Şifrenizi girin"
                  required
                />
                <button
                  type="button"
                  className="touch-target absolute right-0 top-0 flex items-center justify-center text-muted transition-colors hover:text-white"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-xs leading-5 text-muted">
              <LockKeyhole
                className="mt-0.5 h-4 w-4 shrink-0 text-brand"
                aria-hidden="true"
              />
              Hesap bilgileriniz şifreli bağlantı üzerinden işlenir ve arayüzde
              saklanmaz.
            </div>

            <div className="grid gap-3 pt-2 sm:grid-cols-[1.15fr_1fr]">
              <Button
                type="submit"
                disabled={loading}
                className="h-12 rounded-xl bg-brand px-5 font-semibold text-white shadow-lg shadow-brand/20 hover:bg-brand/90"
              >
                {loading ? 'Bağlanıyor...' : 'Giriş Yap'}
                {!loading && (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
              <Button
                type="button"
                onClick={handleSignUp}
                disabled={loading}
                variant="outline"
                className="h-12 rounded-xl border-white/[0.14] bg-white/[0.025] px-5 text-white hover:border-brand/40 hover:bg-brand/[0.08]"
              >
                Kayıt Ol
              </Button>
            </div>
          </form>
        </div>
      </section>
    </main>
  )
}
