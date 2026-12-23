import { createClient } from '@supabase/supabase-js';
const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
function isPublicKey(value: string) {
  if (value.startsWith('sb_publishable_')) return true;
  try {
    const payload = value.split('.')[1];
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon';
  } catch { return false; }
}
export const configured = /^https:\/\/[^/]+\.supabase\.co\/?$/.test(url) && isPublicKey(key);
export const supabase = configured ? createClient(url,key,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}}) : null;


// Cliente independiente: nunca sustituye la sesión del líder.
export async function provisionAccount(email: string, password: string) {
  if (!configured) throw new Error('Conexión no configurada');
  const isolated = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'mf-provision-v7'}});
  const {data,error} = await isolated.auth.signUp({email,password,options:{data:{mf_account_kind:'member'},emailRedirectTo:new URL(import.meta.env.BASE_URL,location.href).href}});
  if(error) throw error;
  if(data.session){await isolated.auth.signOut({scope:'local'});throw new Error('Activa Confirm email en Authentication: el registro debe exigir confirmación');}
}
