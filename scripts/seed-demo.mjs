import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = resolve(process.cwd(), '.env.local');
  const content = readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function composeField(tags, note) {
  const cleanNote = (note || '').trim();
  if (tags.length > 0 && cleanNote) return `${tags.join(', ')} — ${cleanNote}`;
  if (tags.length > 0) return tags.join(', ');
  return cleanNote;
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const reset = process.argv.includes('--reset');

  if (reset) {
    const { error: delErr } = await supabase.from('users').delete().eq('is_demo', true);
    if (delErr) throw delErr;
  } else {
    const { count, error: countErr } = await supabase
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('is_demo', true);
    if (countErr) throw countErr;
    if ((count ?? 0) >= 8) {
      console.log(`Demo profiles already present (${count}). Skipping seed (pass --reset to replace).`);
      return;
    }
  }

  const raw = JSON.parse(
    readFileSync(resolve(process.cwd(), 'src/config/demo-profiles.json'), 'utf8')
  );

  const rows = raw.map((item) => ({
    name: item.name,
    organization: item.organization,
    contact_info: item.contact_info,
    contact_type: item.contact_type,
    seeking_tags: item.seeking_tags,
    seeking_note: item.seeking_note,
    seeking: composeField(item.seeking_tags, item.seeking_note),
    offering_tags: item.offering_tags,
    offering_note: item.offering_note,
    offering: composeField(item.offering_tags, item.offering_note),
    context: item.context,
    open_to_meetup: item.open_to_meetup,
    is_demo: true,
  }));

  const { data, error } = await supabase.from('users').insert(rows).select('id, name, organization');
  if (error) throw error;
  console.log(`Seeded ${data.length} demo profiles into public.users.`);
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
