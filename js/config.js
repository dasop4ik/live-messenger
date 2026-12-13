/**
 * Live Messenger — Supabase configuration.
 *
 * Заполните url и anonKey из Supabase Dashboard → Project Settings → API.
 * Пока значения не заданы, приложение работает в локальном режиме (localStorage),
 * поэтому его можно открыть даже без интернета.
 */
window.LIVE_SUPABASE = {
  url: 'https://vfyllvpcotscyepsbxuz.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZmeWxsdnBjb3RzY3llcHNieHV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjY5NDcsImV4cCI6MjExMjY0Mjk0N30.1uykExhIyCyVHFGDQLs9t_G3PMWo_FUmXiNQ2I_6nrQ',
  // Публичный бакет для вложений (создаётся в supabase/schema.sql).
  mediaBucket: 'media'
};
