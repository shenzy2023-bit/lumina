'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ShieldCheck, Lock, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { setAdminKey as storeAdminKey } from '@/lib/adminSession'

interface SecretAdminModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
}

export const SecretAdminModal: React.FC<SecretAdminModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const router = useRouter()
  const [adminKey, setAdminKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmed = adminKey.trim()
    if (!trimmed) {
      setError('Lütfen yönetici anahtarını girin.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/admin/metrics', {
        headers: {
          'X-Admin-Key': trimmed
        }
      })
      if (!res.ok) {
        throw new Error('Geçersiz anahtar veya erişim reddedildi.')
      }

      // Anahtar yalnızca bellek içinde tutulur (localStorage'a yazılmaz).
      storeAdminKey(trimmed)
      toast.success('Yönetici girişi doğrulandı.')
      onClose()
      if (onSuccess) onSuccess()
      router.push('/admin')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erişim engellendi.')
      toast.error('Geçersiz anahtar.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[380px] bg-background border-border">
        <DialogHeader>
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary mb-2">
            <Lock className="h-5 w-5" />
          </div>
          <DialogTitle className="text-center text-sm font-semibold">
            Gizli Yönetici Erişimi
          </DialogTitle>
          <DialogDescription className="text-center text-xs text-muted-foreground">
            Lumina yönetim paneline erişmek için yetkili anahtarınızı girin.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleVerify} className="space-y-4 py-2">
          <div>
            <input
              autoFocus
              type="password"
              placeholder="Admin Secret Key"
              value={adminKey}
              onChange={(e) => {
                setAdminKey(e.target.value)
                if (error) setError('')
              }}
              className="w-full rounded-lg border border-border bg-background-secondary px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {error && (
              <p className="mt-1.5 text-xs text-red-500 font-medium">{error}</p>
            )}
          </div>

          <DialogFooter className="flex gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={loading}
              className="text-xs text-muted-foreground"
            >
              Vazgeç
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={loading || !adminKey.trim()}
              className="text-xs bg-primary text-background font-medium hover:bg-primary/90"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Doğrulanıyor...
                </>
              ) : (
                <>
                  <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                  Giriş Yap
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default SecretAdminModal
