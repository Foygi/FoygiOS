-- FoygiOS · Supabase schema
-- Execute no SQL Editor do projeto Supabase (um projeto privado, apenas um usuário autorizado).
-- O frontend usa somente a chave anon/public. Nunca coloque service_role no navegador.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  record_type text not null,
  title text not null default 'Sem título',
  payload jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.app_records add column if not exists deleted_at timestamptz;
create index if not exists app_records_owner_type_idx on public.app_records(owner_id, record_type, updated_at desc);
create index if not exists app_records_payload_gin_idx on public.app_records using gin(payload);
create index if not exists app_records_trash_idx on public.app_records(owner_id, deleted_at) where deleted_at is not null;

create table if not exists public.app_settings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  snapshot jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_owner_created_idx on public.audit_logs(owner_id, created_at desc);

create table if not exists public.portfolio_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  content jsonb not null default '{}'::jsonb,
  versions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Tabela separada: o visitante público nunca recebe o conteúdo de rascunho.
create table if not exists public.portfolio_published (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  content jsonb not null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.portfolio_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slug text not null,
  data jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  pin_order integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, slug)
);
create index if not exists portfolio_projects_public_idx on public.portfolio_projects(is_published, pin_order);

-- Cápsulas: metadados sempre visíveis ao proprietário; conteúdo só após open_at.
create table if not exists public.time_capsules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  open_at timestamptz not null,
  edit_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint capsule_deadlines_valid check (edit_until <= open_at),
  constraint capsule_edit_deadline_future check (edit_until > created_at)
);
create table if not exists public.time_capsule_content (
  capsule_id uuid primary key references public.time_capsules(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- updated_at automatizado.
drop trigger if exists app_records_updated_at on public.app_records;
create trigger app_records_updated_at before update on public.app_records for each row execute function public.set_updated_at();
drop trigger if exists app_settings_updated_at on public.app_settings;
create trigger app_settings_updated_at before update on public.app_settings for each row execute function public.set_updated_at();
drop trigger if exists portfolio_drafts_updated_at on public.portfolio_drafts;
create trigger portfolio_drafts_updated_at before update on public.portfolio_drafts for each row execute function public.set_updated_at();
drop trigger if exists portfolio_published_updated_at on public.portfolio_published;
create trigger portfolio_published_updated_at before update on public.portfolio_published for each row execute function public.set_updated_at();
drop trigger if exists portfolio_projects_updated_at on public.portfolio_projects;
create trigger portfolio_projects_updated_at before update on public.portfolio_projects for each row execute function public.set_updated_at();
drop trigger if exists time_capsules_updated_at on public.time_capsules;
create trigger time_capsules_updated_at before update on public.time_capsules for each row execute function public.set_updated_at();
drop trigger if exists capsule_content_updated_at on public.time_capsule_content;
create trigger capsule_content_updated_at before update on public.time_capsule_content for each row execute function public.set_updated_at();

-- Bloqueio de exclusão/edição de cápsulas depois do prazo é aplicado por RLS no banco.

-- Log automático de alterações dos registros pessoais.
create or replace function public.log_app_record_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.audit_logs(owner_id, entity_type, entity_id, action, snapshot)
    values(old.owner_id, old.record_type, old.id, 'deleted', to_jsonb(old));
    return old;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs(owner_id, entity_type, entity_id, action, snapshot)
    values(
      new.owner_id, new.record_type, new.id,
      case
        when old.deleted_at is null and new.deleted_at is not null then 'deleted'
        when old.deleted_at is not null and new.deleted_at is null then 'restored'
        else 'updated'
      end,
      jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
    );
    return new;
  else
    insert into public.audit_logs(owner_id, entity_type, entity_id, action, snapshot)
    values(new.owner_id, new.record_type, new.id, 'created', to_jsonb(new));
    return new;
  end if;
end;
$$;
drop trigger if exists app_records_audit on public.app_records;
create trigger app_records_audit after insert or update or delete on public.app_records for each row execute function public.log_app_record_change();

-- Auditoria adicional para preferências, versões/publicações e cápsulas.
create or replace function public.log_owned_table_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_id uuid;
  v_action text;
  v_snapshot jsonb;
begin
  if tg_op = 'DELETE' then
    v_owner := old.owner_id;
    if tg_table_name = 'time_capsule_content' then v_id := old.capsule_id; else v_id := old.id; end if;
    v_action := 'deleted'; v_snapshot := to_jsonb(old);
  elsif tg_op = 'UPDATE' then
    v_owner := new.owner_id;
    if tg_table_name = 'time_capsule_content' then v_id := new.capsule_id; else v_id := new.id; end if;
    v_action := 'updated'; v_snapshot := jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new));
  else
    v_owner := new.owner_id;
    if tg_table_name = 'time_capsule_content' then v_id := new.capsule_id; else v_id := new.id; end if;
    v_action := 'created'; v_snapshot := to_jsonb(new);
  end if;
  insert into public.audit_logs(owner_id, entity_type, entity_id, action, snapshot)
  values(v_owner, tg_table_name, v_id, v_action, v_snapshot);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after insert or update or delete on public.app_settings for each row execute function public.log_owned_table_change();
drop trigger if exists portfolio_drafts_audit on public.portfolio_drafts;
create trigger portfolio_drafts_audit after insert or update or delete on public.portfolio_drafts for each row execute function public.log_owned_table_change();
drop trigger if exists portfolio_published_audit on public.portfolio_published;
create trigger portfolio_published_audit after insert or update or delete on public.portfolio_published for each row execute function public.log_owned_table_change();
drop trigger if exists portfolio_projects_audit on public.portfolio_projects;
create trigger portfolio_projects_audit after insert or update or delete on public.portfolio_projects for each row execute function public.log_owned_table_change();
drop trigger if exists time_capsules_audit on public.time_capsules;
create trigger time_capsules_audit after insert or update or delete on public.time_capsules for each row execute function public.log_owned_table_change();
drop trigger if exists time_capsule_content_audit on public.time_capsule_content;
create trigger time_capsule_content_audit after insert or update or delete on public.time_capsule_content for each row execute function public.log_owned_table_change();

-- Exclusão de projeto exige a palavra exata e ocorre no servidor.
create or replace function public.delete_project_confirmed(p_project_id uuid, p_confirmation text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid := auth.uid();
  v_count integer := 0;
begin
  if v_owner is null then raise exception 'Autenticação necessária.'; end if;
  if p_confirmation <> 'EXCLUIR' then raise exception 'Confirmação inválida.'; end if;
  if not exists (select 1 from public.app_records where id = p_project_id and owner_id = v_owner and record_type = 'projects') then
    raise exception 'Projeto não encontrado ou sem permissão.';
  end if;
  -- Preserva tarefas/documentos vinculados como registros independentes, removendo apenas o vínculo.
  update public.app_records
     set payload = payload - 'project_id'
   where owner_id = v_owner and payload ->> 'project_id' = p_project_id::text;
  get diagnostics v_count = row_count;
  delete from public.app_records where id = p_project_id and owner_id = v_owner and record_type = 'projects';
  return jsonb_build_object('deleted', true, 'unlinked_records', v_count);
end;
$$;
revoke all on function public.delete_project_confirmed(uuid, text) from public;
grant execute on function public.delete_project_confirmed(uuid, text) to authenticated;

-- O tipo do registro é imutável: impede converter um projeto em outro tipo para contornar a exclusão confirmada.
create or replace function public.prevent_record_type_change()
returns trigger language plpgsql as $$
begin
  if old.record_type <> new.record_type then raise exception 'O tipo de registro não pode ser alterado.'; end if;
  return new;
end;
$$;
drop trigger if exists app_records_type_immutable on public.app_records;
create trigger app_records_type_immutable before update on public.app_records for each row execute function public.prevent_record_type_change();

-- RLS: todas as tabelas privadas isoladas por auth.uid().
alter table public.profiles enable row level security;
alter table public.app_records enable row level security;
alter table public.app_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.portfolio_drafts enable row level security;
alter table public.portfolio_published enable row level security;
alter table public.portfolio_projects enable row level security;
alter table public.time_capsules enable row level security;
alter table public.time_capsule_content enable row level security;

drop policy if exists profiles_owner_all on public.profiles;
create policy profiles_owner_all on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists app_records_owner_select on public.app_records;
create policy app_records_owner_select on public.app_records for select to authenticated using (owner_id = auth.uid());
drop policy if exists app_records_owner_insert on public.app_records;
create policy app_records_owner_insert on public.app_records for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists app_records_owner_update on public.app_records;
create policy app_records_owner_update on public.app_records for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists app_records_owner_delete on public.app_records;
create policy app_records_owner_delete on public.app_records for delete to authenticated using (owner_id = auth.uid() and record_type <> 'projects');

drop policy if exists app_settings_owner_all on public.app_settings;
create policy app_settings_owner_all on public.app_settings for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists audit_logs_owner_select on public.audit_logs;
create policy audit_logs_owner_select on public.audit_logs for select to authenticated using (owner_id = auth.uid());
drop policy if exists portfolio_drafts_owner_all on public.portfolio_drafts;
create policy portfolio_drafts_owner_all on public.portfolio_drafts for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists portfolio_published_public_read on public.portfolio_published;
create policy portfolio_published_public_read on public.portfolio_published for select to anon, authenticated using (true);
drop policy if exists portfolio_published_owner_write on public.portfolio_published;
create policy portfolio_published_owner_write on public.portfolio_published for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists portfolio_projects_public_read on public.portfolio_projects;
create policy portfolio_projects_public_read on public.portfolio_projects for select to anon, authenticated using (is_published = true or owner_id = auth.uid());
drop policy if exists portfolio_projects_owner_insert on public.portfolio_projects;
create policy portfolio_projects_owner_insert on public.portfolio_projects for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists portfolio_projects_owner_update on public.portfolio_projects;
create policy portfolio_projects_owner_update on public.portfolio_projects for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists portfolio_projects_owner_delete on public.portfolio_projects;
create policy portfolio_projects_owner_delete on public.portfolio_projects for delete to authenticated using (owner_id = auth.uid());

drop policy if exists capsules_owner_select on public.time_capsules;
create policy capsules_owner_select on public.time_capsules for select to authenticated using (owner_id = auth.uid());
drop policy if exists capsules_owner_insert on public.time_capsules;
create policy capsules_owner_insert on public.time_capsules for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists capsules_owner_update_before_lock on public.time_capsules;
create policy capsules_owner_update_before_lock on public.time_capsules for update to authenticated using (owner_id = auth.uid() and now() < edit_until) with check (owner_id = auth.uid() and now() < edit_until);
drop policy if exists capsules_owner_delete_before_lock on public.time_capsules;
create policy capsules_owner_delete_before_lock on public.time_capsules for delete to authenticated using (owner_id = auth.uid() and now() < edit_until);
drop policy if exists capsule_content_insert_before_lock on public.time_capsule_content;
create policy capsule_content_insert_before_lock on public.time_capsule_content for insert to authenticated with check (
  owner_id = auth.uid() and exists (select 1 from public.time_capsules c where c.id = capsule_id and c.owner_id = auth.uid() and now() < c.edit_until)
);
drop policy if exists capsule_content_update_before_lock on public.time_capsule_content;
create policy capsule_content_update_before_lock on public.time_capsule_content for update to authenticated using (
  owner_id = auth.uid() and exists (select 1 from public.time_capsules c where c.id = capsule_id and c.owner_id = auth.uid() and now() < c.edit_until)
) with check (
  owner_id = auth.uid() and exists (select 1 from public.time_capsules c where c.id = capsule_id and c.owner_id = auth.uid() and now() < c.edit_until)
);
drop policy if exists capsule_content_select_after_open on public.time_capsule_content;
create policy capsule_content_select_after_open on public.time_capsule_content for select to authenticated using (
  owner_id = auth.uid() and exists (select 1 from public.time_capsules c where c.id = capsule_id and c.owner_id = auth.uid() and (now() < c.edit_until or now() >= c.open_at))
);

-- Storage privado. O caminho deve começar com o UUID do usuário: <uid>/...
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('private-files', 'private-files', false, 52428800, null)
on conflict (id) do nothing;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio-media', 'portfolio-media', true, 15728640, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists private_files_owner_read on storage.objects;
drop policy if exists private_files_owner_read on storage.objects;
create policy private_files_owner_read on storage.objects for select to authenticated using (bucket_id = 'private-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists private_files_owner_insert on storage.objects;
drop policy if exists private_files_owner_insert on storage.objects;
create policy private_files_owner_insert on storage.objects for insert to authenticated with check (bucket_id = 'private-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists private_files_owner_update on storage.objects;
drop policy if exists private_files_owner_update on storage.objects;
create policy private_files_owner_update on storage.objects for update to authenticated using (bucket_id = 'private-files' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'private-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists private_files_owner_delete on storage.objects;
drop policy if exists private_files_owner_delete on storage.objects;
create policy private_files_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'private-files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists portfolio_media_public_read on storage.objects;
drop policy if exists portfolio_media_public_read on storage.objects;
create policy portfolio_media_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'portfolio-media');
drop policy if exists portfolio_media_owner_insert on storage.objects;
drop policy if exists portfolio_media_owner_insert on storage.objects;
create policy portfolio_media_owner_insert on storage.objects for insert to authenticated with check (bucket_id = 'portfolio-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists portfolio_media_owner_update on storage.objects;
drop policy if exists portfolio_media_owner_update on storage.objects;
create policy portfolio_media_owner_update on storage.objects for update to authenticated using (bucket_id = 'portfolio-media' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'portfolio-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists portfolio_media_owner_delete on storage.objects;
drop policy if exists portfolio_media_owner_delete on storage.objects;
create policy portfolio_media_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'portfolio-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- IMPORTANTE: no Supabase Authentication > Users, crie somente a conta autorizada.
-- Desabilite signups públicos em Authentication > Settings > Enable sign ups.

-- Privilégios de API: RLS continua sendo a camada efetiva de autorização.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.app_records to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert, update, delete on public.portfolio_drafts to authenticated;
grant select on public.portfolio_published to anon, authenticated;
grant insert, update, delete on public.portfolio_published to authenticated;
grant select on public.portfolio_projects to anon, authenticated;
grant insert, update, delete on public.portfolio_projects to authenticated;
grant select, insert, update, delete on public.time_capsules to authenticated;
grant select, insert, update on public.time_capsule_content to authenticated;
