// Cliente Supabase (browser, UMD) + config por localStorage
const SUPABASE_CONFIG_KEY = 'app_supabase_config';

function getStoredSupabaseConfig() {
  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.url && obj.anonKey) return { url: String(obj.url).trim(), anonKey: String(obj.anonKey).trim() };
  } catch {}
  return null;
}

function saveSupabaseConfig(url, anonKey) {
  localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify({ url: String(url || '').trim(), anonKey: String(anonKey || '').trim() }));
}

function clearSupabaseConfig() {
  localStorage.removeItem(SUPABASE_CONFIG_KEY);
}

function getSupabaseConfig() {
  const stored = getStoredSupabaseConfig();
  if (stored && stored.url && stored.anonKey) return stored;
  const cfg = window.APP_CONFIG || {};
  return {
    url: (cfg.SUPABASE_URL || '').trim(),
    anonKey: (cfg.SUPABASE_ANON_KEY || '').trim(),
  };
}

function hasSupabaseConfig() {
  const { url, anonKey } = getSupabaseConfig();
  return !!url && !!anonKey && !url.includes('COLE_AQUI') && !anonKey.includes('COLE_AQUI');
}

let supabaseClient = null;
function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || url.includes('COLE_AQUI') || anonKey.includes('COLE_AQUI')) {
    console.warn('Supabase n?o configurado. Use a aba Configura??o.');
    return null;
  }
  const lib = window.supabase;
  if (!lib || typeof lib.createClient !== 'function') {
    console.error('Biblioteca Supabase n?o carregou. Verifique a conex?o/CDN.');
    return null;
  }
  supabaseClient = lib.createClient(url, anonKey);
  return supabaseClient;
}

function resetSupabaseClient() { supabaseClient = null; }

window.getStoredSupabaseConfig = getStoredSupabaseConfig;
window.saveSupabaseConfig = saveSupabaseConfig;
window.clearSupabaseConfig = clearSupabaseConfig;
window.getSupabaseConfig = getSupabaseConfig;
window.hasSupabaseConfig = hasSupabaseConfig;
window.resetSupabaseClient = resetSupabaseClient;
