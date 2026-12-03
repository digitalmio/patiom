-- D1-backed rate limits for login-code sending. Each send reserves one row per
-- bucket (email, IP, global) before the email is handed to Cloudflare Email
-- Service, so concurrent requests cannot blow past the caps.
create table if not exists auth_otp_sends (
  id text not null,
  bucket text not null,
  created_at integer not null,
  primary key (id, bucket)
);

create index if not exists auth_otp_sends_bucket_idx
  on auth_otp_sends(bucket, created_at);
create index if not exists auth_otp_sends_time_idx
  on auth_otp_sends(created_at);
