import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://REDACTED_PROJECT.supabase.co'
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'REDACTED_SUPABASE_PUBLISHABLE_KEY'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
