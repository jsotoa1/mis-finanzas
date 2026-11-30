import { supabase } from './supabase'

const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/notify`

export type PushState = 'unsupported' | 'needs_install' | 'denied' | 'off' | 'on'

/** iOS solo permite push en apps agregadas a la pantalla de inicio. */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS() && !isStandalone() ? 'needs_install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

function b64ToU8(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

async function authHeaders() {
  const { data } = await supabase!.auth.getSession()
  return { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token ?? ''}` }
}

/** Pide permiso, suscribe este dispositivo y guarda la suscripción en la nube. */
export async function enablePush(): Promise<PushState> {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off'
  const { public_key } = await (await fetch(FN)).json()
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(public_key) }))
  const j = sub.toJSON()
  const { data: u } = await supabase!.auth.getUser()
  if (!u.user) return 'off'
  const device = isIOS() ? 'iPhone/iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Otro'
  await supabase!.from('push_subscriptions').upsert({ user_id: u.user.id, endpoint: sub.endpoint, keys: j.keys, device }, { onConflict: 'endpoint' })
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) {
    await supabase!.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
  return 'off'
}

export async function sendTestPush(): Promise<string> {
  const r = await fetch(FN, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ action: 'test' }) })
  const j = await r.json()
  return r.ok ? (j.sent ? 'Enviada. Debe aparecer en unos segundos.' : 'No hay dispositivos suscritos.') : `Error: ${j.error ?? r.status}`
}

export async function runChecksNow(workspaceId: string): Promise<string> {
  const r = await fetch(FN, { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ action: 'check', workspace_id: workspaceId }) })
  const j = await r.json()
  return r.ok ? `Revisión hecha: ${j.sent} aviso${j.sent === 1 ? '' : 's'} enviado${j.sent === 1 ? '' : 's'}.` : `Error: ${j.error ?? r.status}`
}
