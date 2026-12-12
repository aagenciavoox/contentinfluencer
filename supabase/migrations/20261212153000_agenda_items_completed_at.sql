alter table public.agenda_items
  add column if not exists completed_at timestamptz;

notify pgrst, 'reload schema';
