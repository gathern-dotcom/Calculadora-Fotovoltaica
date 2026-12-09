// La clave "anon" de Supabase es pública por diseño: la protección real son
// las reglas RLS (supabase/migrations). Configúrala en Vercel como variable.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://brcnxiqetcuhnfvlcwgp.supabase.co';

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJyY254aXFldGN1aG5mdmxjd2dwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NzE0OTIsImV4cCI6MjEwMjA0NzQ5Mn0.8gLSBhfwXcG_A7JMoRo0ZPHNFvi6YcQmzQljMYM-BIg';
