import { createClient } from '@supabase/supabase-js'
// Publishable (public) key: safe in client code. Data access is controlled by row-level security in the database.
export const SUPABASE_URL = 'https://cckdbynrbjbmxuxnahil.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_VRBgdqwx6h5Uz0yUNRQklQ_RGIqpOIs'
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
export const SITE_URL = 'https://nasirhussain92.github.io/kiet-records-portal/'
