-- Applicant data is isolated from customers, bookings and public data access.
create schema if not exists recruiting;
revoke all on schema recruiting from public, anon, authenticated;
grant usage on schema recruiting to service_role;
create table recruiting.applications (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 role text not null default 'Founding Hardware Engineer',
 payload jsonb not null check (jsonb_typeof(payload)='object' and length(payload::text)<=40000),
 submitted_at timestamptz not null default now()
);
create index applications_submitted_idx on recruiting.applications(submitted_at desc,id desc);
create table recruiting.rate_limits (ip_hash text primary key, window_start timestamptz not null, submissions integer not null);
alter table recruiting.applications enable row level security;
alter table recruiting.rate_limits enable row level security;
revoke all on recruiting.applications,recruiting.rate_limits from public,anon,authenticated;
grant select,insert on recruiting.applications to service_role;
grant select,insert,update,delete on recruiting.rate_limits to service_role;
create or replace function public.submit_hardware_application(p_request_id uuid,p_application jsonb,p_ip_hash text)
returns void language plpgsql security invoker set search_path='' as $$
declare previous jsonb; attempts integer;
begin
 if p_ip_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid rate key'; end if;
 perform pg_advisory_xact_lock(hashtextextended('hardware-request:'||p_request_id::text,0));
 select payload into previous from recruiting.applications where request_id=p_request_id;
 if found then
  if previous<>p_application then raise exception 'Request already used'; end if;
  return;
 end if;
 insert into recruiting.rate_limits values(p_ip_hash,now(),1)
 on conflict(ip_hash) do update set
  submissions=case when recruiting.rate_limits.window_start<now()-interval '1 hour' then 1 else recruiting.rate_limits.submissions+1 end,
  window_start=case when recruiting.rate_limits.window_start<now()-interval '1 hour' then now() else recruiting.rate_limits.window_start end
 returning submissions into attempts;
 if attempts>10 then raise exception using errcode='P0429',message='Submission limit reached'; end if;
 insert into recruiting.applications(request_id,payload) values(p_request_id,p_application);
 delete from recruiting.rate_limits where window_start<now()-interval '2 days';
end $$;
create or replace function public.list_hardware_applications(p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(a) order by submitted_at desc,id desc),'[]'::jsonb) from (
 select id,role,submitted_at,payload->>'name' as name,payload->>'email' as email,payload->>'phone' as phone
 from recruiting.applications
 where p_before is null or (submitted_at,id)<(p_before,p_before_id)
 order by submitted_at desc,id desc limit 50
 ) a;
$$;
create or replace function public.get_hardware_application(p_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',id,'role',role,'submitted_at',submitted_at,'application',payload) from recruiting.applications where id=p_id;
$$;
revoke all on function public.submit_hardware_application(uuid,jsonb,text),public.list_hardware_applications(timestamptz,uuid),public.get_hardware_application(uuid) from public,anon,authenticated;
grant execute on function public.submit_hardware_application(uuid,jsonb,text),public.list_hardware_applications(timestamptz,uuid),public.get_hardware_application(uuid) to service_role;
