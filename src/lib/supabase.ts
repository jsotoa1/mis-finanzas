import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// La nube es opcional: sin variables de entorno la app corre 100 % local.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// Tipo de enlace con el que se abrió la app (invite | recovery). Se lee antes de que el cliente limpie la URL.
export const authLinkType: string | null = (() => {
  try { return new URLSearchParams(location.hash.replace(/^#\/?/, '')).get('type') } catch { return null }
})()

// Solo en desarrollo: ?demo en localhost abre la app en modo local (sin cuenta) para revisar pantallas.
const demo = import.meta.env.DEV && location.hostname === 'localhost' && new URLSearchParams(location.search).has('demo')
export const cloudEnabled = Boolean(url && anon) && !demo

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true } })
  : null
