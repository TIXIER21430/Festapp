import {createClient} from '@supabase/supabase-js';
import {getSharedFestappClient} from './supabaseClient.js';
import {FESTAPP_SUPABASE_URL} from './supabaseSharedRead.js';

const key = import.meta.env.VITE_FEST_ASSISTANT_AUTH_KEY;

const previewClient = import.meta.env.VITE_FEST_ASSISTANT_ENABLED === 'true' &&
  key?.startsWith('sb_publishable_')
  ? createClient(FESTAPP_SUPABASE_URL, key, {
    auth: {storageKey: 'festapp-assistant-preview-auth', detectSessionInUrl: false},
  })
  : null;

export const assistantClient = import.meta.env.VITE_FESTAPP_PRODUCTION_MODE === 'true'
  ? getSharedFestappClient()
  : previewClient;
