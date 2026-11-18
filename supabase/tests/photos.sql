-- Step 37: screened pictures (record_photo_check, photo_checks, submit_game with a checked picture). Run in
-- the SQL editor of the DEV project (snlqgkthdmxovzfccoko) after the migrations. Never on prod.
--
-- One DO block: it adds a TEST secret's hash (the service's real secret is never needed here), makes an
-- anonymous player who declared 16 and over, an adult account, a teen account, a player without a band and
-- a fifth adult for the daily limit, then calls the functions AS those players (the "authenticated" role
-- with their JWT claims, as PostgREST does), checking: a request without a session cannot record; a wrong,
-- short or missing secret is refused and nothing is stored; a teen or a player without a band is refused;
-- a screening opens (pending) and closes (approved, refused, error), an approved one with nothing flagged;
-- a final verdict on the same bytes stands (no second screening, nothing counted); closing without an open
-- screening is refused; the 21st screening of a day is refused with 23514 and the constraint
-- photo_checks_daily_limit; a key that does not match its owner and hash cannot be stored; a player reads
-- its own screenings only, writes none and reads no secret; submit_game takes a game naming the sender's
-- approved picture and refuses an unscreened, refused or another player's picture and a picture in a sound
-- slot; delete_my_data takes the screenings. The block ALWAYS ends with an error on purpose, so nothing it
-- made or changed is kept: the message starts with "PASS" when every check held, or "FAIL" with the first
-- one that did not.

do $test$
declare
  v_admin text := current_user;
  v_secret text := 'sqltest-' || md5(random()::text) || md5(random()::text);
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t uuid := gen_random_uuid();
  n uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  v_sha1 text := repeat('1', 64);
  v_sha2 text := repeat('2', 64);
  v_sha3 text := repeat('3', 64);
  v_game jsonb := '{"id":"sqltest-p1","template":"runner","version":"1.1.0","title":"Selfie Sprint","creator":"x","source":"engine","tags":["silly"],"length":"short","assets":{"runner":"/library/runner/runner/neon.svg","obstacle":"/library/runner/obstacle/neon.svg","jump":"/library/runner/jump/chip.wav","crash":"/library/runner/crash/chip.wav"},"params":{},"texts":{"title":"Selfie Sprint"},"levels":[{"pattern":"flat","seed":1}]}';
  v_key text;
  v_result jsonb;
  v_case record;
  i integer;
  passed text[] := '{}';
begin
  -- A call as a player; returns the call's jsonb, or {"code": <SQLSTATE>, "message": ..., "constraint": ...}.
  create function pg_temp.call(p_admin text, p_user uuid, p_anonymous boolean, p_sql text)
  returns jsonb language plpgsql as $f$
  declare v_out jsonb; v_constraint text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    perform set_config('role', 'authenticated', true);
    begin
      execute p_sql into v_out;
    exception when others then
      get stacked diagnostics v_constraint = constraint_name;
      v_out := jsonb_build_object('code', sqlstate, 'message', sqlerrm, 'constraint', v_constraint);
    end;
    perform set_config('role', p_admin, true);
    perform set_config('request.jwt.claims', '', true);
    return v_out;
  end $f$;
  create function pg_temp.record(p_admin text, p_user uuid, p_anonymous boolean, p_secret text, p_sha text, p_type text, p_verdict text, p_categories text[] default '{}')
  returns jsonb language sql as $f$
    select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.record_photo_check(%L, %L, %L, %L, %L::text[], %L)', p_secret, p_sha, p_type, p_verdict, p_categories, '@cf/test/model'))
  $f$;
  create function pg_temp.submit(p_admin text, p_user uuid, p_anonymous boolean, p_game jsonb)
  returns jsonb language sql as $f$ select pg_temp.call(p_admin, p_user, p_anonymous, format('select public.submit_game(%L::jsonb)', p_game)) $f$;
  create function pg_temp.checks(p_user uuid) returns bigint language sql as $f$ select count(*) from public.photo_checks c where c.user_id = p_user $f$;

  insert into private.photo_check_secrets (hash, note) values (encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'), 'sql test');
  insert into auth.users (id, aud, role, is_anonymous, raw_user_meta_data)
  select x.u, 'authenticated', 'authenticated', x.anon, '{}'::jsonb
  from (values (a, true), (b, false), (t, false), (n, true), (l, false)) as x(u, anon);
  insert into public.profiles (id, former_guest_id, kind, age_band)
  values (a, 'guestPhotoA', 'anon', 'adult'), (b, 'guestPhotoB', 'account', 'adult'), (t, 'guestPhotoT', 'account', 'teen'), (n, 'guestPhotoN', 'anon', null), (l, 'guestPhotoL', 'account', 'adult');

  -- 1. No session: no call at all.
  perform set_config('role', 'anon', true);
  begin
    perform public.record_photo_check(v_secret, v_sha1, 'image/png', 'pending');
    raise exception 'FAIL: a request without a session called record_photo_check' using errcode = 'P0001';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', v_admin, true);
  passed := passed || 'a request without a session cannot call record_photo_check'::text;

  -- 2. The secret: wrong, short or missing is refused (42501) and nothing is stored.
  for v_case in select * from (values ('a wrong secret', 'sqltest-' || repeat('x', 40)), ('a short secret', 'short'), ('no secret', null::text), ('the hash itself', encode(sha256(convert_to(v_secret, 'UTF8')), 'hex'))) as c(what, secret) loop
    v_result := pg_temp.record(v_admin, a, true, v_case.secret, v_sha1, 'image/png', 'approved');
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  if pg_temp.checks(a) <> 0 then
    raise exception 'FAIL: a refused call stored a screening';
  end if;
  passed := passed || 'record_photo_check refuses a wrong, short or missing secret (and the hash in place of the secret) with 42501, nothing stored'::text;

  -- 3. Only players of 16 and over: a teen and a player without a band are refused, even with the secret.
  v_result := pg_temp.record(v_admin, t, false, v_secret, v_sha1, 'image/png', 'pending');
  if v_result ->> 'code' is distinct from '42501' then
    raise exception 'FAIL: a teen opened a screening: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, n, true, v_secret, v_sha1, 'image/png', 'pending');
  if v_result ->> 'code' is distinct from '42501' or pg_temp.checks(t) + pg_temp.checks(n) <> 0 then
    raise exception 'FAIL: a player without a band opened a screening: %', v_result;
  end if;
  passed := passed || 'a teen and a player without a band are refused (42501), even with the secret'::text;

  -- 4. A screening opens, then closes approved; the key is photos/<user>/<sha256>.<ext>.
  v_key := 'photos/' || a::text || '/' || v_sha1 || '.png';
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha1, 'image/png', 'pending');
  if v_result ->> 'verdict' is distinct from 'pending' or v_result ->> 'key' is distinct from v_key or (v_result ->> 'reused')::boolean then
    raise exception 'FAIL: the opening: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha1, 'image/png', 'approved', '{sexual}');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an approval with a flag was taken: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha1, 'image/png', 'approved');
  if v_result ->> 'verdict' is distinct from 'approved' or (select c.verdict from public.photo_checks c where c.user_id = a and c.key = v_key) <> 'approved'
    or (select c.model from public.photo_checks c where c.user_id = a and c.key = v_key) <> '@cf/test/model' then
    raise exception 'FAIL: the approval: %', v_result;
  end if;
  passed := passed || 'a screening opens pending and closes approved (an approval with a flag refused), keyed photos/<user>/<sha256>.<ext>'::text;

  -- 5. A final verdict on the same bytes stands: no second screening, no new row.
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha1, 'image/png', 'pending');
  if v_result ->> 'verdict' is distinct from 'approved' or not (v_result ->> 'reused')::boolean or pg_temp.checks(a) <> 1 then
    raise exception 'FAIL: a second screening of the same picture: % (rows %)', v_result, pg_temp.checks(a);
  end if;
  passed := passed || 'the same bytes again: the approval stands (reused), no second screening'::text;

  -- 6. Refused and error; closing with nothing open is refused; a bad hash, type or category too.
  perform pg_temp.record(v_admin, a, true, v_secret, v_sha2, 'image/webp', 'pending');
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha2, 'image/webp', 'refused', '{child,people}');
  if v_result ->> 'verdict' is distinct from 'refused' or (select c.categories from public.photo_checks c where c.user_id = a and c.sha256 = v_sha2) <> '{child,people}' then
    raise exception 'FAIL: the refusal: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha2, 'image/webp', 'pending');
  if v_result ->> 'verdict' is distinct from 'refused' or not (v_result ->> 'reused')::boolean then
    raise exception 'FAIL: a refused picture screened again: %', v_result;
  end if;
  perform pg_temp.record(v_admin, a, true, v_secret, v_sha3, 'image/webp', 'pending');
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha3, 'image/webp', 'error');
  if v_result ->> 'verdict' is distinct from 'error' then
    raise exception 'FAIL: the error: %', v_result;
  end if;
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha3, 'image/webp', 'approved');
  if v_result ->> 'code' is distinct from 'P0002' then
    raise exception 'FAIL: a verdict without an open screening: %', v_result;
  end if;
  for v_case in select * from (values ('an upper-case hash', repeat('A', 64), 'image/png', '{}'::text[]), ('a jpeg', v_sha1, 'image/jpeg', '{}'::text[]), ('an unknown category', v_sha1, 'image/png', '{gambling}'::text[])) as c(what, sha, type, cats) loop
    v_result := pg_temp.record(v_admin, a, true, v_secret, v_case.sha, v_case.type, 'pending', v_case.cats);
    if v_result ->> 'code' is distinct from '22023' then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  v_result := pg_temp.record(v_admin, a, true, v_secret, v_sha1, 'image/png', 'refused', '{gambling}');
  if v_result ->> 'code' is distinct from '22023' then
    raise exception 'FAIL: an unknown category was taken on close: %', v_result;
  end if;
  passed := passed || 'refused (with its categories) and error close a screening; a refusal stands too; closing with nothing open (P0002), a bad hash, type or category (22023) are refused'::text;

  -- 7. The daily limit: 20 screenings a day; the 21st is refused with 23514 photo_checks_daily_limit.
  for i in 1..20 loop
    v_result := pg_temp.record(v_admin, l, false, v_secret, lpad(to_hex(i), 64, 'a'), 'image/webp', 'pending');
    if v_result ->> 'verdict' is distinct from 'pending' then
      raise exception 'FAIL: screening % of the day: %', i, v_result;
    end if;
  end loop;
  v_result := pg_temp.record(v_admin, l, false, v_secret, repeat('f', 64), 'image/webp', 'pending');
  if v_result ->> 'code' is distinct from '23514' or v_result ->> 'constraint' is distinct from 'photo_checks_daily_limit' or pg_temp.checks(l) <> 20 then
    raise exception 'FAIL: the 21st screening of the day: % (rows %)', v_result, pg_temp.checks(l);
  end if;
  -- A final verdict already given still answers (reused, nothing counted) past the limit: none for l, so a close works.
  v_result := pg_temp.record(v_admin, l, false, v_secret, lpad(to_hex(1), 64, 'a'), 'image/webp', 'approved');
  if v_result ->> 'verdict' is distinct from 'approved' then
    raise exception 'FAIL: closing a screening past the limit: %', v_result;
  end if;
  passed := passed || 'the 21st screening of a day is refused with 23514 photo_checks_daily_limit (an open one still closes)'::text;

  -- 8. A key must be its owner's and its hash's: the table refuses anything else, even from the owner of the database.
  begin
    insert into public.photo_checks (user_id, key, sha256, verdict) values (a, 'photos/' || b::text || '/' || v_sha1 || '.png', v_sha1, 'approved');
    raise exception 'FAIL: a key of another player was stored' using errcode = 'P0001';
  exception when check_violation then null;
  end;
  passed := passed || 'a screening''s key must be photos/<its user>/<its sha256>.<webp|png> (a check constraint)'::text;

  -- 9. Row level security: a player reads its own screenings only, writes none, reads no secret.
  v_result := pg_temp.call(v_admin, a, true, 'select count(*)::text::jsonb from public.photo_checks');
  if v_result::text <> '3' then
    raise exception 'FAIL: the player read % screenings (its own are 3)', v_result;
  end if;
  v_result := pg_temp.call(v_admin, b, false, 'select count(*)::text::jsonb from public.photo_checks');
  if v_result::text <> '0' then
    raise exception 'FAIL: another player read screenings: %', v_result;
  end if;
  for v_case in select * from (values
      ('an insert', format('insert into public.photo_checks (user_id, key, sha256, verdict) values (%L, %L, %L, ''approved'') returning 1', a, 'photos/' || a::text || '/' || repeat('9', 64) || '.png', repeat('9', 64))),
      ('an update', 'update public.photo_checks set verdict = ''approved'' where verdict = ''refused'' returning 1'),
      ('a delete', 'delete from public.photo_checks where verdict = ''refused'' returning 1'),
      ('a read of the secrets', 'select count(*)::text::jsonb from private.photo_check_secrets')) as c(what, stmt) loop
    v_result := pg_temp.call(v_admin, a, true, v_case.stmt);
    if v_result ->> 'code' is distinct from '42501' then
      raise exception 'FAIL: % by a client: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'a player reads its own screenings only and can insert, update or delete none; no client reads the secrets'::text;

  -- 10. submit_game: the sender's approved picture is taken; anything else is refused with 22023.
  v_result := pg_temp.submit(v_admin, a, true, jsonb_set(v_game, '{assets,runner}', to_jsonb(v_key)));
  if v_result ->> 'status' is distinct from 'review' or (select g.definition -> 'assets' ->> 'runner' from public.games g where g.id = 'sqltest-p1') <> v_key then
    raise exception 'FAIL: a game with the sender''s approved picture: %', v_result;
  end if;
  for v_case in select * from (values
      ('a refused picture', a, true, 'photos/' || a::text || '/' || v_sha2 || '.webp', 'runner'),
      ('a picture with an error', a, true, 'photos/' || a::text || '/' || v_sha3 || '.webp', 'runner'),
      ('a picture never screened', a, true, 'photos/' || a::text || '/' || repeat('7', 64) || '.png', 'runner'),
      ('another player''s approved picture', b, false, v_key, 'runner'),
      ('the right hash with another extension', a, true, 'photos/' || a::text || '/' || v_sha1 || '.webp', 'runner'),
      ('a picture in a sound slot', a, true, v_key, 'jump'),
      ('a malformed key', a, true, 'photos/' || a::text || '/../' || v_sha1 || '.png', 'runner')) as c(what, sender, anon, path, slot) loop
    v_result := pg_temp.submit(v_admin, v_case.sender, v_case.anon, jsonb_set(jsonb_set(v_game, '{id}', '"sqltest-p2"'), array['assets', v_case.slot], to_jsonb(v_case.path)));
    if v_result ->> 'code' is distinct from '22023' or exists (select 1 from public.games g where g.id = 'sqltest-p2') then
      raise exception 'FAIL: % was taken: %', v_case.what, v_result;
    end if;
  end loop;
  passed := passed || 'submit_game takes the sender''s approved picture and refuses (22023) a refused, failed, unscreened or another player''s picture, another extension, a sound slot and a malformed key'::text;

  -- 11. delete_my_data takes the screenings.
  v_result := pg_temp.call(v_admin, a, true, 'select public.delete_my_data()');
  if (v_result ->> 'photos')::integer <> 3 or pg_temp.checks(a) <> 0 or (v_result ->> 'games')::integer <> 1 then
    raise exception 'FAIL: delete_my_data: %', v_result;
  end if;
  passed := passed || 'delete_my_data deletes the caller''s screenings (and says how many)'::text;

  raise exception 'PASS: all % picture checks held (this error rolls the test back on purpose): %', array_length(passed, 1), array_to_string(passed, '; ');
end;
$test$;
