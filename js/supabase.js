async function getSupabase() {
  if (window.supabaseClient) return window.supabaseClient;
  if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_ANON_KEY === 'undefined') {
    console.warn('Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js');
    return null;
  }
  const supabaseLib = window.supabase;
  const create = (supabaseLib && typeof supabaseLib.createClient === 'function')
    ? supabaseLib.createClient.bind(supabaseLib)
    : (typeof createClient === 'function' ? createClient : null);
  if (!create) {
    console.error('supabase-js não carregou. Verifique o <script> no index.html.');
    return null;
  }
  window.supabaseClient = create(SUPABASE_URL, SUPABASE_ANON_KEY);
  return window.supabaseClient;
}
