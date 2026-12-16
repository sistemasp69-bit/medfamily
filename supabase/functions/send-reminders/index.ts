import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const expected = Deno.env.get('REMINDER_CRON_SECRET');
  if (!expected || request.headers.get('Authorization') !== `Bearer ${expected}`) {
    return new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM_EMAIL');
  if (!url || !serviceKey || !resendKey || !from) {
    return new Response(JSON.stringify({ error: 'Faltan SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY o RESEND_FROM_EMAIL.' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const now = new Date().toISOString();
  const { data: due, error } = await admin.from('mf_reminders')
    .select('id,event_id,created_by,label,due_at,notification_attempts')
    .eq('done', false).is('notification_sent_at', null)
    .not('created_by', 'is', null).lte('due_at', now)
    .lt('notification_attempts', 5).order('due_at').limit(50);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  let sent = 0;
  let skipped = 0;
  for (const reminder of due || []) {
    const { data: preference } = await admin.from('mf_notification_preferences')
      .select('email_enabled').eq('user_id', reminder.created_by).maybeSingle();
    if (!preference?.email_enabled) { skipped++; continue; }

    const { data: account, error: accountError } = await admin.auth.admin.getUserById(reminder.created_by);
    if (accountError || !account.user?.email) { skipped++; continue; }

    // Compare-and-set: evita que dos ejecuciones cron envíen el mismo correo.
    const attempts = reminder.notification_attempts || 0;
    const { data: claim, error: claimError } = await admin.from('mf_reminders')
      .update({ notification_attempts: attempts + 1, notification_last_attempt_at: now, notification_error: null })
      .eq('id', reminder.id).eq('notification_attempts', attempts)
      .is('notification_sent_at', null).select('id').maybeSingle();
    if (claimError || !claim) { skipped++; continue; }

    const { data: event } = await admin.from('mf_clinical_events')
      .select('kind,details').eq('id', reminder.event_id).maybeSingle();
    const status = String(event?.details?.Estado || '').toLocaleLowerCase('es');
    if ((event?.kind === 'appointment' && ['cancelada', 'concluida'].includes(status)) ||
        (event?.kind === 'prescription' && ['completado', 'suspendido'].includes(status))) {
      await admin.from('mf_reminders').update({ notification_sent_at: now, notification_error: 'Omitido: evento cerrado.' }).eq('id', reminder.id);
      skipped++;
      continue;
    }

    const { error: sendError } = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [account.user.email],
        subject: 'Recordatorio pendiente · MedFamily',
        text: `Tienes un recordatorio pendiente en MedFamily (${reminder.label}). Ingresa a tu cuenta para consultar los detalles. Fecha programada: ${new Date(reminder.due_at).toLocaleString('es-EC', { timeZone: 'America/Guayaquil' })}. Por privacidad, este correo no incluye información clínica.`,
      }),
    }).then(async (response) => ({ error: response.ok ? null : new Error((await response.text()).slice(0, 500)) }))
      .catch((cause) => ({ error: cause instanceof Error ? cause : new Error(String(cause)) }));

    if (sendError) {
      await admin.from('mf_reminders').update({
        notification_error: sendError.message.slice(0, 500),
      }).eq('id', reminder.id);
      continue;
    }
    await admin.from('mf_reminders').update({ notification_sent_at: now, notification_last_attempt_at: now, notification_error: null }).eq('id', reminder.id);
    sent++;
  }

  return new Response(JSON.stringify({ processed: due?.length || 0, sent, skipped }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
