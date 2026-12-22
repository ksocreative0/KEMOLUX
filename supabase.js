(function () {
  'use strict';

  const config = window.KEMOLUX_SUPABASE_CONFIG || {};
  const hasLibrary = Boolean(window.supabase && window.supabase.createClient);
  const hasConfig = Boolean(config.url && config.anonKey);

  if (!hasLibrary || !hasConfig) {
    window.kemoluxSupabase = null;
    console.error(
      'KÉMOLUX Supabase is not ready.',
      { hasLibrary, hasProjectUrl: Boolean(config.url), hasPublicKey: Boolean(config.anonKey) }
    );
    return;
  }

  window.kemoluxSupabase = window.supabase.createClient(
    config.url,
    config.anonKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  console.info('KÉMOLUX Supabase client initialized.');
})();
