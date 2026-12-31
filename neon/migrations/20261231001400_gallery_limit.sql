-- Gallery limit, December 2026: the gallery holds at most 100 photographs.
--
-- The dashboard stops an upload that would go over the limit. This rule makes the
-- database refuse it as well, whichever way the rows arrive. Photographs already in the
-- gallery are never removed by this migration. Safe to run more than once.

create or replace function public.enforce_gallery_limit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_limit constant integer := 100;
  v_count integer;
begin
  select count(*) into v_count from public.gallery_images;
  if v_count > v_limit then
    raise exception 'The gallery can hold up to % photographs. Delete some before adding more.', v_limit
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

drop trigger if exists gallery_images_limit on public.gallery_images;
create trigger gallery_images_limit
  after insert on public.gallery_images
  for each statement
  execute function public.enforce_gallery_limit();
