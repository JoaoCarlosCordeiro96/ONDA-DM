import { createClient } from '@supabase/supabase-js'

// These are public browser credentials. Keep secret/service_role keys out of the frontend.
const supabaseUrl = 'https://skknzzsgkxatfjlzzwki.supabase.co'
const supabasePublishableKey = 'sb_publishable_kFbJuCtLSU5UThGuqYI5oQ_8RSn96Qx'

export const supabase = createClient(supabaseUrl, supabasePublishableKey)
