-- Cómo va a ser la semana del cliente en la cocina: aparatos que tiene, tiempo de cada día y si cocina a diario o en lote
-- (ver src/lib/weekPrefs.ts). Lo rellena el cliente en su app y el nutricionista lo lee de su ficha al montar el menú.
--
-- Igual que food_dislikes (0069): la tabla `clientes` solo la escribe el nutricionista (0044), así que el cliente usa
-- funciones que solo tocan ESTA columna de SU ficha. La app limpia el contenido; aquí se pone el límite de forma y tamaño.
alter table public.clientes add column if not exists week_prefs jsonb not null default '{}'::jsonb;

alter table public.clientes drop constraint if exists clientes_week_prefs_forma;
alter table public.clientes add constraint clientes_week_prefs_forma
  check (jsonb_typeof(week_prefs) = 'object' and octet_length(week_prefs::text) <= 4000);

-- El cliente lee las suyas (get_my_client_profile no las devuelve y cambiarla obligaría a recrearla).
create or replace function public.get_my_week_prefs(p_client_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  select c.week_prefs into v from clientes c where c.id = p_client_id and c.auth_user_id = auth.uid();
  if not found then raise exception 'No autorizado'; end if;
  return v;
end;
$$;

-- El cliente guarda las suyas. La fecha la pone el servidor; devuelve lo guardado.
create or replace function public.set_my_week_prefs(p_client_id uuid, p_prefs jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' then raise exception 'Formato no válido'; end if;
  v := (p_prefs - 'updatedAt') || jsonb_build_object('updatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  if octet_length(v::text) > 4000 then raise exception 'Demasiado largo'; end if;
  update public.clientes set week_prefs = v where id = p_client_id and auth_user_id = auth.uid();
  if not found then raise exception 'No autorizado'; end if;
  return v;
end;
$$;

revoke all on function public.get_my_week_prefs(uuid) from public, anon;
revoke all on function public.set_my_week_prefs(uuid, jsonb) from public, anon;
grant execute on function public.get_my_week_prefs(uuid) to authenticated;
grant execute on function public.set_my_week_prefs(uuid, jsonb) to authenticated;
