import { createClient } from '@supabase/supabase-js'

// SECURITY: proje adresi ve publishable anahtar kod içine gömülmez. Değerler
// yoksa uygulama sessizce başka bir projeye bağlanmak yerine açıkça uyarır.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''

if (!supabaseUrl || !supabaseAnonKey) {
  console.error(
    '[Lumina] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY tanımlı değil. ' +
      'Kimlik doğrulama devre dışı kalacak. frontend/.env.example dosyasını kopyalayın.'
  )
}

// createClient geçersiz URL'de modül yüklenirken hata fırlatır; yapılandırma
// eksikken uygulamanın tamamen çökmesi yerine açık bir hata ile devam ediyoruz.
export const supabase = createClient(
  supabaseUrl || 'http://localhost:54321',
  supabaseAnonKey || 'missing-publishable-key'
)
