/**
 * Yönetici anahtarı için bellek-içi (in-memory) depo.
 *
 * SECURITY: Yüksek yetkili bir sır localStorage/sessionStorage'a yazılmamalıdır.
 * Aynı origin'de çalışan herhangi bir script (XSS, kötü niyetli eklenti) kalıcı
 * depodaki değeri okuyabilir. Bu depo yalnızca sekme ömrü boyunca yaşar; sayfa
 * yenilendiğinde anahtar yeniden istenir.
 */
let adminKey: string | null = null

export const getAdminKey = (): string | null => adminKey

export const setAdminKey = (key: string): void => {
  const trimmed = key.trim()
  adminKey = trimmed.length > 0 ? trimmed : null
}

export const clearAdminKey = (): void => {
  adminKey = null
}

export const isAdminUnlocked = (): boolean => adminKey !== null
