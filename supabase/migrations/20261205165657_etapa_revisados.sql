SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';

-- Algumas instâncias ainda guardam publicações com o status legado Postado.
ALTER TABLE public.contents
  DROP CONSTRAINT IF EXISTS contents_status_allowed_check,
  ADD CONSTRAINT contents_status_allowed_check
  CHECK (status IN ('Ideia', 'Roteiro', 'Revisado', 'Produção', 'Edição', 'Publicado', 'Postado')) NOT VALID;

ALTER TABLE public.contents
  VALIDATE CONSTRAINT contents_status_allowed_check;

INSERT INTO public.user_preferences (user_id, key, value)
SELECT id, 'script_review_stage', 'true'
FROM auth.users
WHERE lower(email) = 'bookshelfanne@gmail.com'
ON CONFLICT (user_id, key) DO NOTHING;
