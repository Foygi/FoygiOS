/*
 * Configuração local opcional.
 * Em produção, prefira configurar SUPABASE_URL e SUPABASE_ANON_KEY
 * nas variáveis do Cloudflare Pages. A Function /api/config injeta esses valores.
 */
window.FOYGIOS_CONFIG = window.FOYGIOS_CONFIG || {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: ""
};
