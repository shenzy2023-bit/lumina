import { supabase } from '@/lib/supabase'

/**
 * Geçerli Supabase oturumunun Bearer başlığını döndürür.
 *
 * LLM/STT gibi sağlayıcı maliyeti doğuran uçlar kimliği doğrulanmış kullanıcıya
 * ayrıcalık tanır; token gönderilmezse anonim günlük kota uygulanır.
 */
export const getAuthHeaders = async (
  extra: Record<string, string> = {}
): Promise<Record<string, string>> => {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  }
}
