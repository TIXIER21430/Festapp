import {createClient} from '@supabase/supabase-js';
import {FESTAPP_SUPABASE_URL} from './supabaseSharedRead.js';

const key = import.meta.env.VITE_FEST_ASSISTANT_AUTH_KEY;

export const assistantClient = import.meta.env.VITE_FEST_ASSISTANT_PREVIEW === 'true' &&
  key?.startsWith('sb_publishable_')
  ? createClient(FESTAPP_SUPABASE_URL, key, {
    auth: {storageKey: 'festapp-assistant-preview-auth', detectSessionInUrl: false},
  })
  : null;
