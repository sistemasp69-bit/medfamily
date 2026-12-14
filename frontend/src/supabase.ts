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
