-- v1.2 step 3 (`crvarnt`): template variants as manifest knobs.
--
--   1. private.template_shape: the action templates' new params (runner move, obstacles, powerup; tap-timing
--      lanes, holds; flick moving, wind) and each template's "variants" with their defaults (mirrors
--      @sap/templates templateShape; schema.test.ts compares the last definition with the manifests). The
--      creator games' check (private.creator_game_issue, called by open_publish, close_publish and
--      submit_game) reads the params from it: a creator game's variant values are checked like any param
--      (a choice among its choices, a switch true or false), with no change to the check itself.
--   2. private.game_variant(template, params): a game's variant word, the variant params off their defaults
--      in the manifest's order joined by '+' ('' on the defaults); mirrors @sap/templates variantOf.
--      private.variant_key(source, template, variant): the order key, then ':' and the variant when there is
--      one (mirrors @sap/shared variantKey).
--   3. public.games.variant: a STORED generated column, private.game_variant(template, definition -> 'params'):
--      the catalog's games get theirs from the seed's definitions and a creator game from the definition
--      close_publish writes, with no change to either (a row's variant follows its definition on every write).
--      Not granted to clients (the column grants of v1.1 step 3 stay as they are): the feed reads it.
--   4. public.feed_next: the spread counts template plus variant. Neighbours differ by template wherever the
--      games allow, exactly as before; when every game left in the group is of the last card's template (the
--      ranked slot's last resort), the next card is first of another VARIANT of it (the most frequent other
--      variant first, the fewest repeats), then anything. Same signature and cards; the opening, its proven
--      first cards for new players, the exploration slot and the creator cap are unchanged. Without variants
--      (every game made before this step) the order is the one of before: the new level finds nothing the old
--      level before it did not. Its temp table is now feed_pool2 (a call of the old function earlier in the
--      same transaction leaves a feed_pool without the new column).
--
-- Idempotent: safe to run twice.

-- ---------------------------------------------------------------------------------------------
-- 1. What each template's games may hold, and its variants (@sap/templates templateShape).
-- ---------------------------------------------------------------------------------------------
create or replace function private.template_shape(p_template text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_template
when 'tap-timing' then '{"category":"timing","major":"1","assets":{"hero":"image","target":"image","backdrop":"image","hit":"sound","miss":"sound","over":"sound"},"requiredAssets":["hero","target","hit"],"texts":{"title":24,"cheer":20},"requiredTexts":["title"],"params":{"bpm":{"type":"number","min":60,"max":180,"step":5},"hit-window":{"type":"number","min":60,"max":240,"step":10},"lives":{"type":"number","min":1,"max":5,"step":1},"mirror":{"type":"boolean"},"beat":{"type":"choice","choices":["pulse","ring","bounce"]},"lanes":{"type":"choice","choices":["one","two","three"]},"holds":{"type":"boolean"}},"patterns":{"steady":20,"syncopated":25,"accelerating":30},"levels":{"min":1,"max":6},"variants":[{"id":"lanes","default":"one"},{"id":"holds","default":false}]}'::jsonb
    when 'runner' then '{"category":"runner","major":"1","assets":{"runner":"image","obstacle":"image","coin":"image","ground":"image","jump":"sound","crash":"sound","pickup":"sound","over":"sound"},"requiredAssets":["runner","obstacle","jump","crash"],"texts":{"title":24,"gameover":24},"requiredTexts":["title"],"params":{"speed":{"type":"number","min":3,"max":12,"step":0.5},"gravity":{"type":"number","min":0.5,"max":2,"step":0.1},"coins":{"type":"boolean"},"theme":{"type":"choice","choices":["day","dusk","night"]},"move":{"type":"choice","choices":["jump","duck","double-jump"]},"obstacles":{"type":"choice","choices":["crates","rows","towers"]},"powerup":{"type":"choice","choices":["none","shield","magnet","slow"]}},"patterns":{"flat":20,"hills":30,"gaps":30},"levels":{"min":1,"max":8},"variants":[{"id":"move","default":"jump"},{"id":"obstacles","default":"crates"},{"id":"powerup","default":"none"}]}'::jsonb
    when 'flick' then '{"category":"physics","major":"1","assets":{"puck":"image","goal":"image","wall":"image","bounce":"sound","score":"sound","launch":"sound","miss":"sound","over":"sound"},"requiredAssets":["puck","goal","score"],"texts":{"title":24,"win":20},"requiredTexts":["title"],"params":{"friction":{"type":"number","min":0.01,"max":0.2,"step":0.01},"power":{"type":"number","min":1,"max":5,"step":0.5},"walls":{"type":"number","min":0,"max":6,"step":1},"tilt-assist":{"type":"boolean"},"table":{"type":"choice","choices":["felt","ice","sand"]},"moving":{"type":"boolean"},"wind":{"type":"boolean"}},"patterns":{"open":15,"corridor":20,"maze":30},"levels":{"min":1,"max":10},"variants":[{"id":"moving","default":false},{"id":"wind","default":false}]}'::jsonb
    when 'quiz' then '{"category":"quiz","major":"1","assets":{"backdrop":"image","host":"image","right":"sound","wrong":"sound","tick":"sound","over":"sound"},"requiredAssets":["backdrop","right"],"texts":{"title":24,"perfect":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":5,"max":25,"step":1},"lives":{"type":"number","min":0,"max":5,"step":1},"shuffle":{"type":"boolean"},"shuffle-questions":{"type":"boolean"},"layout":{"type":"choice","choices":["stack","grid"]},"style":{"type":"choice","choices":["show","paper","neon"]}},"patterns":{"quiz":60},"levels":{"min":1,"max":1},"content":{"kind":"quiz","label":"Questions","questions":{"min":2,"max":10},"answers":{"min":2,"max":4},"questionMax":100,"answerMax":32,"timer":"timer","reveal":1.5,"timerDefault":12}}'::jsonb
    when 'story' then '{"category":"story","major":"1","assets":{"outside":"image","inside":"image","night":"image","hero":"image","friend":"image","choose":"sound","good":"sound","over":"sound"},"requiredAssets":["outside","inside","night","hero","friend","choose"],"texts":{"title":24,"good-end":24,"the-end":24},"requiredTexts":["title"],"params":{"timer":{"type":"number","min":0,"max":20,"step":5},"typing":{"type":"choice","choices":["type","instant"]},"frame":{"type":"choice","choices":["bubble","book","screen"]}},"patterns":{"story":60},"levels":{"min":1,"max":1},"content":{"kind":"story","label":"Scenes","scenes":{"min":3,"max":12},"choices":{"min":2,"max":3},"endings":{"min":2,"max":6},"textMax":140,"choiceMax":32,"places":["outside","inside","night"],"characters":["hero","friend"],"timer":"timer","read":8,"turn":1,"timerDefault":15}}'::jsonb
  end
$$;

comment on function private.template_shape(text) is 'Steps 35, v1.2 steps 2 and 3: what a template''s games may hold (slots, texts, params, level patterns with their seconds, bounds, a text template''s content limits, the variants with their defaults); null for an unknown template. Mirrors @sap/templates templateShape.';

revoke all on function private.template_shape(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. A game's variant word and the feed's variant key.
-- ---------------------------------------------------------------------------------------------
create or replace function private.game_variant(p_template text, p_params jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(string_agg(w.word, '+' order by w.i), '')
  from (
    select v.i,
      case
        when p_params is null or jsonb_typeof(p_params) <> 'object' or not (p_params ? (v.item ->> 'id')) then null
        when (p_params -> (v.item ->> 'id')) = (v.item -> 'default') then null
        when jsonb_typeof(v.item -> 'default') = 'boolean' then
          case
            when jsonb_typeof(p_params -> (v.item ->> 'id')) <> 'boolean' then null
            when (p_params ->> (v.item ->> 'id'))::boolean then v.item ->> 'id'
            else 'no-' || (v.item ->> 'id')
          end
        when jsonb_typeof(p_params -> (v.item ->> 'id')) = 'string' then p_params ->> (v.item ->> 'id')
        else null
      end as word
    from jsonb_array_elements(coalesce(private.template_shape(p_template) -> 'variants', '[]'::jsonb)) with ordinality as v(item, i)
  ) w
  where w.word is not null
$$;

comment on function private.game_variant(text, jsonb) is 'v1.2 step 3: a game''s variant word: its template''s variant params off their defaults, in order, joined by +; empty on the defaults (every game made before the variants). Mirrors @sap/templates variantOf.';

revoke all on function private.game_variant(text, jsonb) from public, anon, authenticated;

create or replace function private.variant_key(p_source text, p_template text, p_variant text)
returns text
language sql
immutable
set search_path = ''
as $$
  select private.order_key(p_source, p_template) || case when coalesce(p_variant, '') <> '' then ':' || p_variant else '' end
$$;

comment on function private.variant_key(text, text, text) is 'v1.2 step 3: the feed''s diversity key with variants: the order key, then : and the variant when there is one. Mirrors @sap/shared variantKey.';

revoke all on function private.variant_key(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The games mirror's variant, generated from each row's definition.
-- ---------------------------------------------------------------------------------------------
alter table public.games add column if not exists variant text generated always as (private.game_variant(template, definition -> 'params')) stored;

comment on column public.games.variant is 'v1.2 step 3: the game''s variant word (private.game_variant of its definition''s params), empty for a game on its template''s defaults; generated, the feed''s spread reads it.';

-- ---------------------------------------------------------------------------------------------
-- 4. The feed: v1.1 step 3's feed_next, its spread counting template plus variant (search "v1.2 step 3").
-- ---------------------------------------------------------------------------------------------
create or replace function public.feed_next(
  after_cursor text default null,
  page_size integer default 10,
  personalized boolean default true,
  seed bigint default 0,
  first_game text default null,
  taste integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_size integer;
  v_personal boolean := coalesce(feed_next.personalized, true);
  v_seed bigint := coalesce(feed_next.seed, 0);
  v_dealt text[] := '{}';
  v_all text[];
  v_start integer;
  v_trial double precision := private.rank_setting('trial_impressions');
  v_t_min double precision := private.rank_setting('taste_min');
  v_t_max double precision := private.rank_setting('taste_max');
  v_t_strength double precision := private.rank_setting('taste_strength');
  v_f_half double precision := private.rank_setting('fresh_half_life_hours');
  v_f_floor double precision := private.rank_setting('fresh_floor');
  v_opening_size integer := private.rank_setting('opening_size')::integer;
  v_cap integer := private.rank_setting('creator_cap')::integer;
  v_window integer := private.rank_setting('creator_window')::integer;
  v_first_n integer := private.rank_setting('first_cards_proven')::integer;
  v_follow_boost double precision := private.rank_setting('follow_boost');
  v_prior double precision := private.prior_quality();
  v_profile public.player_taste%rowtype;
  v_has_profile boolean := false;
  v_seen_count integer := 0;
  v_opening boolean;
  v_protect boolean;
  v_guard boolean;
  v_picks text[] := '{}';
  v_short boolean := false;
  v_steer boolean := false;
  v_explore integer[];
  v_pos integer;
  v_prev text;
  v_prev_v text;
  v_group_seen boolean;
  v_rest integer;
  v_allowed text[];
  v_capped text[];
  v_keys text[];
  v_round text[] := '{}';
  v_shown text[] := '{}';
  v_key text;
  v_pick text;
  v_slot text;
  v_score double precision;
  v_level integer;
  v_try integer;
  v_cards jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'feed_next needs a signed-in user (an anonymous session is enough)' using errcode = '42501';
  end if;
  v_size := least(greatest(coalesce(feed_next.page_size, 10), 1), private.rank_setting('page_max')::integer);

  -- The cursor: "v1:" then the ids dealt so far, in order.
  if feed_next.after_cursor is not null and feed_next.after_cursor <> '' then
    if left(feed_next.after_cursor, 3) <> 'v1:' or length(feed_next.after_cursor) > 70000 then
      raise exception 'feed_next: unknown cursor' using errcode = '22023';
    end if;
    v_dealt := array_remove(string_to_array(substr(feed_next.after_cursor, 4), ','), '');
  end if;
  v_start := cardinality(v_dealt);
  v_all := v_dealt;

  -- The player (personalized only): the taste profile, the published games seen before, the picks.
  if v_personal then
    select * into v_profile from public.player_taste t where t.user_id = v_user;
    v_has_profile := found;
    select count(distinct e.game) into v_seen_count
    from public.events e
    join public.games g on g.id = e.game and g.status = 'published'
    where e.user_id = v_user and e.name = 'impression';
    if feed_next.taste between 1 and 255 then
      select coalesce(array_agg(m.mood order by m.i), '{}') into v_picks
      from unnest(array['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly']) with ordinality as m(mood, i)
      where ((feed_next.taste / 4) >> (m.i::integer - 1)) & 1 = 1;
      v_short := feed_next.taste % 4 = 1;
      v_steer := cardinality(v_picks) > 0 or v_short;
    end if;
  end if;
  -- The variety opening: new players, and everyone when not personalized (v0.1: a first visit's order).
  -- Step 33: the same sessions get their first cards from proven games.
  v_opening := not v_personal or v_seen_count < private.rank_setting('new_player_seen');

  if v_start >= private.rank_setting('cursor_max') then
    return jsonb_build_object('v', 1, 'cards', v_cards, 'cursor', 'v1:' || array_to_string(v_all, ','), 'done', true, 'opening', v_opening, 'personalized', v_personal);
  end if;

  -- The candidates: published, not dealt yet, not reported by this player (unless the review dismissed
  -- the report), each with its rank = quality x taste match x freshness (the last two personalized only)
  -- and (step 33) whether it is proven. v1.1 step 3: not a held creator's game; x follow_boost for a
  -- followed creator's game (personalized only); "creator" is the cap's key: the handle (the house
  -- account's games each count apart), else the name on the card.
  create temp table if not exists feed_pool2 (
    game text primary key,
    key text not null,
    -- v1.2 step 3: the key with the variant (private.variant_key).
    vkey text not null,
    category text,
    creator text,
    moods text[],
    len text,
    handle boolean,
    rank double precision not null,
    seen boolean not null,
    impressions integer not null,
    trial boolean not null,
    proven boolean not null,
    tiebreak bigint not null,
    taken boolean not null default false
  ) on commit drop;
  -- Truncate, not a bare delete: API requests run under pg_safeupdate, which refuses DELETE without WHERE.
  truncate pg_temp.feed_pool2;

  insert into pg_temp.feed_pool2 (game, key, vkey, category, creator, moods, len, handle, rank, seen, impressions, trial, proven, tiebreak)
  select
    g.id,
    private.order_key(g.source, g.template),
    private.variant_key(g.source, g.template, g.variant),
    g.category,
    case when g.creator_handle = 'swipeandplay' then 'house:' || g.id else coalesce(g.creator_handle, g.creator) end,
    g.moods,
    g.length,
    g.handle_mode,
    coalesce(sc.quality, v_prior) * tm.match * fr.fresh * (case when fo.creator is not null then v_follow_boost else 1 end),
    s.game is not null,
    coalesce(sc.impressions, 0),
    coalesce(sc.impressions, 0) < v_trial,
    private.is_proven(coalesce(sc.impressions, 0), coalesce(sc.quality, v_prior), v_prior),
    hashtextextended(g.id || ':' || v_seed::text, 0)
  from public.games g
  left join public.game_scores sc on sc.game = g.id
  left join (
    select e.game, max(least(e.at, e.received_at)) as seen_at
    from public.events e
    where e.user_id = v_user and e.name = 'impression' and e.game is not null
    group by e.game
  ) s on v_personal and s.game = g.id
  left join public.follows fo on v_personal and fo.user_id = v_user and fo.creator = g.creator_handle
  cross join lateral (
    select case when v_has_profile then least(v_t_max, greatest(v_t_min, 1 + v_t_strength * (
      coalesce((v_profile.templates ->> private.order_key(g.source, g.template))::double precision, 0)
      + coalesce((v_profile.categories ->> g.category)::double precision, 0)
      + coalesce((select avg((v_profile.moods ->> mm.mood)::double precision) from unnest(g.moods) as mm(mood)), 0)
    ) / 3)) else 1 end as match
  ) tm
  cross join lateral (
    select case when s.game is null then 1::double precision
      else greatest(v_f_floor, 1 - power(0.5::double precision, greatest(extract(epoch from (now() - s.seen_at))::double precision, 0) / 3600.0 / v_f_half))
    end as fresh
  ) fr
  where g.status = 'published'
    and not g.creator_hidden
    and not (g.id = any (v_dealt))
    and not exists (
      select 1 from public.reports r
      where r.game = g.id and r.reporter = v_user and r.status <> 'dismissed'
    );

  v_explore := private.explore_positions(v_seed, v_start + v_size);

  for v_pos in v_start .. v_start + v_size - 1 loop
    exit when not exists (select 1 from pg_temp.feed_pool2 c where not c.taken);

    -- Step 33, first impressions: in the first cards of an opening session only proven games are dealt
    -- while one is left (the guard: it beats the creator cap and the spread, which then apply among the
    -- proven games), and no exploration slot is dealt there at all.
    v_protect := v_opening and v_pos < v_first_n;
    v_guard := v_protect and exists (select 1 from pg_temp.feed_pool2 c where not c.taken and c.proven);

    -- The neighbour to differ from, and the creators already at their cap in the last cards.
    -- v1.2 step 3: and its variant key.
    select private.order_key(g.source, g.template), private.variant_key(g.source, g.template, g.variant) into v_prev, v_prev_v from public.games g where g.id = v_all[cardinality(v_all)];
    if cardinality(v_all) = 0 then
      v_prev := null;
      v_prev_v := null;
    end if;
    select coalesce(array_agg(x.creator), '{}') into v_capped
    from (
      select case when g.creator_handle = 'swipeandplay' then 'house:' || g.id else coalesce(g.creator_handle, g.creator) end as creator
      from unnest(v_all[greatest(cardinality(v_all) - v_window + 2, 1):cardinality(v_all)]) as d(id)
      join public.games g on g.id = d.id
      group by 1
      having count(*) >= v_cap
    ) x;

    -- The group dealt now: the unseen games, then (personalized) the games seen before.
    v_group_seen := v_personal and not exists (select 1 from pg_temp.feed_pool2 c where not c.taken and not c.seen and (not v_guard or c.proven));
    -- v0.1's spread: the keys that, placed here, still leave an order without two neighbours alike.
    select count(*)::integer - 1 into v_rest from pg_temp.feed_pool2 c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven);
    with counts as (
      select c.key, count(*)::integer as n from pg_temp.feed_pool2 c where not c.taken and c.seen = v_group_seen and (not v_guard or c.proven) group by c.key
    )
    select coalesce(array_agg(k.key), '{}') into v_allowed
    from counts k
    where not exists (
      select 1 from counts k2
      where (k2.key = k.key and k2.n - 1 > v_rest / 2) or (k2.key <> k.key and k2.n > (v_rest + 1) / 2)
    );

    v_pick := null;
    v_slot := null;

    -- 1. A deep link's game goes first (the player asked for it: proven or not).
    if v_pos = 0 and feed_next.first_game is not null then
      select c.game into v_pick from pg_temp.feed_pool2 c where c.game = feed_next.first_game and not c.taken;
      if v_pick is not null then v_slot := 'linked'; end if;
    end if;

    -- 2. The opening (v0.1's rule): the keys round-robin, in the order the ranking meets them (with
    --    picks that steer, the key with the best fitting card first; step 33: keys with a proven game
    --    first); within a key unseen first, then no handle mode, then the picks, then the fewest moods
    --    already shown, then the rank.
    if v_pick is null and v_opening and v_pos < v_opening_size then
      if v_keys is null then
        select coalesce(array_agg(k.key order by k.ineligible, k.cost, k.best desc, k.tie), '{}') into v_keys
        from (
          select c.key,
            min(case when not v_guard or c.proven then 0 else 1 end) as ineligible,
            min(case when v_steer then
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + 100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
              + (case when v_short and c.len <> 'short' then 10 else 0 end)
            else 0 end) as cost,
            max(c.rank) as best,
            min(c.tiebreak) as tie
          from pg_temp.feed_pool2 c
          where not c.taken
          group by c.key
        ) k;
      end if;
      for v_try in 1 .. 2 loop
        foreach v_key in array v_keys loop
          continue when v_key = any (v_round) or v_key is not distinct from v_prev;
          for v_level in 0 .. 1 loop
            select c.game into v_pick
            from pg_temp.feed_pool2 c
            where not c.taken and c.key = v_key
              and (not v_guard or c.proven)
              and (v_level >= 1 or not (c.creator = any (v_capped)))
            order by
              (case when c.seen then 1000000 else 0 end) + (case when c.handle then 100000 else 0 end)
              + (case when v_steer then
                  100 * (select count(*) from unnest(v_picks) as p(mood) where not (p.mood = any (c.moods)))
                  + (case when v_short and c.len <> 'short' then 10 else 0 end)
                else 0 end)
              + (select count(*) from unnest(c.moods) as m(mood) where m.mood = any (v_shown)),
              c.rank desc, c.tiebreak
            limit 1;
            exit when v_pick is not null;
          end loop;
          exit when v_pick is not null;
        end loop;
        exit when v_pick is not null;
        -- Every key had its turn this round: the next round.
        v_round := '{}';
      end loop;
      if v_pick is not null then
        v_slot := 'opening';
        v_round := v_round || (select c.key from pg_temp.feed_pool2 c where c.game = v_pick);
        v_shown := v_shown || coalesce((select c.moods from pg_temp.feed_pool2 c where c.game = v_pick), '{}');
      end if;
    end if;

    -- 3. The exploration slot: a new or low-data game (fewest impressions first), every 5th to 8th card;
    --    never among an opening session's first cards (step 33).
    if v_pick is null and not v_protect and v_pos = any (v_explore) then
      for v_level in 0 .. 3 loop
        select c.game into v_pick
        from pg_temp.feed_pool2 c
        where not c.taken and c.trial
          and c.key is distinct from v_prev
          and (v_level >= 3 or not (c.creator = any (v_capped)))
          and (v_level >= 2 or c.seen = v_group_seen)
          and (v_level >= 1 or c.key = any (v_allowed))
        order by c.seen, c.impressions, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      if v_pick is not null then v_slot := 'explore'; end if;
    end if;

    -- 4. The ranked slot: the best rank of the group that keeps the spread and the creator cap; then
    --    without the cap; then the most frequent other key (the fewest repeats); v1.2 step 3: then, when
    --    every game left is of the last card's key, the most frequent other variant of it; then anything
    --    left (step 33: among the proven games while the guard holds).
    if v_pick is null then
      for v_level in 0 .. 4 loop
        select c.game into v_pick
        from pg_temp.feed_pool2 c
        where not c.taken and c.seen = v_group_seen
          and (not v_guard or c.proven)
          and (v_level >= 3 or c.key is distinct from v_prev)
          and (v_level <> 3 or c.vkey is distinct from v_prev_v)
          and (v_level >= 2 or c.key = any (v_allowed))
          and (v_level >= 1 or not (c.creator = any (v_capped)))
        order by
          case
            when v_level = 2 then (select count(*) from pg_temp.feed_pool2 c2 where not c2.taken and c2.seen = v_group_seen and (not v_guard or c2.proven) and c2.key = c.key)
            when v_level = 3 then (select count(*) from pg_temp.feed_pool2 c2 where not c2.taken and c2.seen = v_group_seen and (not v_guard or c2.proven) and c2.vkey = c.vkey)
            else 0
          end desc,
          c.rank desc, c.tiebreak
        limit 1;
        exit when v_pick is not null;
      end loop;
      v_slot := 'ranked';
    end if;

    exit when v_pick is null;
    update pg_temp.feed_pool2 c set taken = true where c.game = v_pick returning c.rank into v_score;
    v_all := v_all || v_pick;
    v_cards := v_cards || jsonb_build_array(jsonb_build_object('game', v_pick, 'slot', v_slot, 'score', round(v_score::numeric, 4), 'position', v_pos));
  end loop;

  return jsonb_build_object(
    'v', 1,
    'cards', v_cards,
    'cursor', 'v1:' || array_to_string(v_all, ','),
    'done', not exists (select 1 from pg_temp.feed_pool2 c where not c.taken),
    'opening', v_opening,
    'personalized', v_personal
  );
end;
$$;

comment on function public.feed_next(text, integer, boolean, bigint, text, integer) is 'The feed API (steps 25 and 33, v1.1 step 3, v1.2 step 3): the next cards of the signed-in player''s session, ranked; an opening session''s first cards are proven games; held creators skipped, followed creators ranked higher; neighbours differ by template, else by variant, where the games allow. Callable by signed-in users (anonymous included).';

revoke all on function public.feed_next(text, integer, boolean, bigint, text, integer) from public, anon;
grant execute on function public.feed_next(text, integer, boolean, bigint, text, integer) to authenticated;
