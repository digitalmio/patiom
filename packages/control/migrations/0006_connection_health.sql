-- Track connection health and serialize Management token refreshes.
-- Supabase rotates refresh tokens on every refresh, so only one writer may
-- refresh a connection at a time and the new token must be persisted promptly.
alter table connections add column status text not null default 'active';
alter table connections add column last_error text;
alter table connections add column last_refreshed_at text;
alter table connections add column refresh_lock_until text;
alter table connections add column refresh_lock_id text;

create index if not exists connections_status_idx on connections(status);
