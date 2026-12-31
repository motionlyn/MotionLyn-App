-- MotionLyn - Chat Global (baru)
-- Cara pakai: buka Supabase Dashboard project yang dipakai chat (aybkkninkwxrnljnwbdq),
-- menu SQL Editor, tempel SELURUH isi file ini, lalu Run. Aman dijalankan ulang.
-- Aplikasi otomatis memakai tabel baru ini setelah SQL dijalankan.

create table if not exists public.ml_chat (
  id         bigint generated always as identity primary key,
  nick       text not null check (char_length(nick) between 1 and 24),
  msg        text not null check (char_length(msg) between 1 and 300),
  sender     text not null,           -- sidik pengirim (IP + perangkat), tidak bisa dibaca aplikasi
  net        text not null,           -- sidik jaringan (IP), tidak bisa dibaca aplikasi
  created_at timestamptz not null default now()
);
create index if not exists ml_chat_sender_idx on public.ml_chat (sender, created_at desc);
create index if not exists ml_chat_time_idx on public.ml_chat (created_at desc);

-- daftar blokir (diisi Owner lewat SQL Editor)
create table if not exists public.ml_chat_blokir (
  sender     text primary key,
  created_at timestamptz not null default now()
);

-- aplikasi hanya boleh MEMBACA kolom id, nick, msg, created_at. Menulis hanya lewat fungsi di bawah.
alter table public.ml_chat enable row level security;
alter table public.ml_chat_blokir enable row level security;
revoke all on public.ml_chat from anon, authenticated;
revoke all on public.ml_chat_blokir from anon, authenticated;
grant select (id, nick, msg, created_at) on public.ml_chat to anon, authenticated;
drop policy if exists ml_chat_baca on public.ml_chat;
create policy ml_chat_baca on public.ml_chat for select to anon, authenticated using (true);

create or replace function public.ml_chat_kirim(p_nick text, p_msg text, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nick text := btrim(regexp_replace(coalesce(p_nick, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_msg  text := btrim(regexp_replace(coalesce(p_msg, ''), '[[:cntrl:]]+', ' ', 'g'));
  v_hdr  json;
  v_ip   text := '';
  v_net  text;
  v_from text;
  v_id   bigint;
begin
  if char_length(v_nick) not between 1 and 24 then return jsonb_build_object('error', 'nama_tidak_valid'); end if;
  if char_length(v_msg) not between 1 and 300 then return jsonb_build_object('error', 'pesan_tidak_valid'); end if;

  begin
    v_hdr := nullif(current_setting('request.headers', true), '')::json;
    v_ip := coalesce(v_hdr ->> 'cf-connecting-ip', btrim(split_part(coalesce(v_hdr ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then v_ip := '';
  end;
  v_net := md5('ml:' || v_ip);
  v_from := md5('ml:' || v_ip || ':' || left(coalesce(p_device, ''), 64));

  -- antre satu per satu supaya batas kecepatan tidak bisa diakali dengan kirim serentak
  perform pg_advisory_xact_lock(hashtext('ml_chat_kirim'));

  if exists (select 1 from ml_chat_blokir b where b.sender in (v_from, v_net)) then
    return jsonb_build_object('error', 'diblokir');
  end if;
  if exists (select 1 from ml_chat where sender = v_from and created_at > clock_timestamp() - interval '2 seconds') then
    return jsonb_build_object('error', 'terlalu_cepat');
  end if;
  if (select count(*) from ml_chat where sender = v_from and created_at > clock_timestamp() - interval '1 minute') >= 15
     or (select count(*) from ml_chat where net = v_net and created_at > clock_timestamp() - interval '1 minute') >= 60
     or (select count(*) from ml_chat where created_at > clock_timestamp() - interval '1 minute') >= 120 then
    return jsonb_build_object('error', 'terlalu_banyak');
  end if;
  if exists (select 1 from ml_chat where sender = v_from and msg = v_msg and created_at > clock_timestamp() - interval '30 seconds') then
    return jsonb_build_object('error', 'pesan_sama');
  end if;

  insert into ml_chat (nick, msg, sender, net, created_at) values (v_nick, v_msg, v_from, v_net, clock_timestamp()) returning id into v_id;
  -- simpan 500 pesan terakhir saja
  delete from ml_chat where id in (select id from ml_chat order by id desc offset 500);
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.ml_chat_kirim(text, text, text) from public;
grant execute on function public.ml_chat_kirim(text, text, text) to anon, authenticated;

-- muat ulang skema API supaya tabel & fungsi langsung dikenali
notify pgrst, 'reload schema';

-- ===== Perintah Owner (jalankan sendiri kalau perlu) =====
-- Hapus satu pesan:        delete from public.ml_chat where id = 123;
-- Blokir pengirim pesan:   insert into public.ml_chat_blokir (sender) select sender from public.ml_chat where id = 123 on conflict do nothing;
-- Kosongkan chat:          delete from public.ml_chat;
-- Tabel chat LAMA (global_chat) masih dipakai aplikasi versi 0.5.40 ke bawah. Kalau semua sudah update,
-- boleh dihapus:           drop table if exists public.global_chat;
