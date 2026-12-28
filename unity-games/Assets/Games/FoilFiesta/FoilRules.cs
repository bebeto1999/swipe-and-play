using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Foil balloons tied in a row on a ribbon rise through the street. Popping one makes the ribbon snap short: its two neighbours are pulled together, and if they are of one kind they burst too, which pulls the next two together.
    /// So where one pops first decides everything. A ribbon of which at least half burst by such pulls lights a lamp; enough lamps raise the party (pulls count 1 to 5 times). A ribbon popped one by one, or a balloon that gets away, puts it down a step. After GRAND seconds the great garland comes, then the run is over.
    /// No pictures and no sounds here: what happened is in `events`.
    /// </summary>
    public sealed class FoilRules
    {
        public const float R = .82f, GAP = 1.72f, W = 10, RUN = 80, GRAND = 14, SNAP = .20f; public const int KINDS = 4, MAXPARTY = 5;
        public enum Ev { Tap, Link, Clear, Away, Party, Grand, Bump, Over }
        public struct Event { public Ev e; public Vector2 at; public int kind, n, pts; }
        public sealed class Balloon { public Vector2 p, v; public int kind, id; public float born, squash; }
        /// <summary>One ribbon. pull[i] belongs to the piece between balloon i and i + 1: 0 it hangs loose, above 0 it has been snapping shut for so many seconds.</summary>
        public sealed class Row { public readonly List<Balloon> b = new(); public readonly List<float> pull = new(); public float x, speed, sway, hang; public int chain, size, id, pulled; public bool linked, lost, grand; public Vector2[] seat; }

        public readonly List<Row> rows = new(); public readonly List<Event> events = new(); public readonly float H; readonly Rng rng;
        public float t; public int points, party = 1, lamps, clears, away, longest, popped, taps, made, grands; public bool over, grand; float wait = .1f; int ids, lastLane = -1; List<int> next;
        /// <summary>So many good ribbons take the party a step up.</summary>
        public int Need => party;
        public float Left => Mathf.Max(0, RUN + GRAND - t);

        public FoilRules(int seed, float high) { rng = new Rng(seed); H = high; }

        /// <summary>The kinds along a ribbon. Mirrored ones burst from their middle; a stranger among them has to go first; two of a kind side by side want two taps.</summary>
        List<int> Pattern()
        {
            var bag = new List<int>(); for (int i = 0; i < KINDS; i++) bag.Insert(rng.I(bag.Count + 1), i); var a = new List<int>(); int arm = made == 0 ? 1 : made < 3 ? 1 + made % 2 : t < 30 ? 1 + rng.I(2) : 2 + rng.I(2); int last = -1;
            int Other(int no) { int k; do k = rng.I(KINDS); while (k == no); return k; }
            for (int i = 0; i <= arm; i++) { int k = i < KINDS ? bag[i] : Other(last); if (k == last) k = Other(last); a.Add(k); last = k; }
            var l = new List<int>(); for (int i = arm; i > 0; i--) l.Add(a[i]); l.Add(a[0]); if (made > 5 && rng.Chance(.22f)) l.Add(a[0]); for (int i = 1; i <= arm; i++) l.Add(a[i]);
            // a stranger at an end (harmless) or inside one arm (the order matters)
            if (made > 2 && l.Count < 7 && rng.Chance(.4f)) { bool top = rng.Chance(.5f); l.Insert(top ? 0 : l.Count, Other(top ? l[0] : l[^1])); }
            else if (made > 6 && l.Count is > 3 and < 8 && rng.Chance(Mathf.Lerp(.25f, .55f, t / RUN))) { int at = 1 + rng.I(arm); if (rng.Chance(.5f)) at = l.Count - at; int k = 0; for (int tries = 0; tries < 12; tries++) { k = rng.I(KINDS); if (k != l[at - 1] && k != l[at]) break; } l.Insert(at, k); }
            return l;
        }
        void Send()
        {
            next ??= Pattern(); var l = next; int lane = -1, from = rng.I(3); for (int i = 0; i < 6 && lane < 0; i++) { int k = (from + i) % 3; if ((i > 2 || k != lastLane) && !Busy(k, l.Count)) lane = k; } if (lane < 0) return; next = null; wait = Mathf.Lerp(1.8f, .8f, t / RUN); lastLane = lane; float whole = Mathf.Lerp(6.8f, 4.4f, Mathf.Clamp01(t / RUN)); // so many seconds one sees a ribbon from end to end, on a tall phone and on a short one
            var w = new Row { x = made == 0 ? 0 : (lane - 1) * 3.1f, speed = Mathf.Max(.7f, (H - (l.Count - 1) * GAP - 2 * R) / whole), sway = rng.R(0, 6.28f), size = l.Count, id = ++ids }; for (int i = 0; i < l.Count; i++) { w.b.Add(new Balloon { kind = l[i], id = ++ids, born = t, p = new Vector2(w.x + Mathf.Sin(i * .9f + w.sway) * .25f, -H / 2 - R - i * GAP + (made == 0 ? 3.5f : 0)) }); if (i > 0) w.pull.Add(0); }
            rows.Add(w); made++;
        }
        /// <summary>A lane is free when the tail in it is so high that a whole new ribbon fits under it.</summary>
        bool Busy(int lane, int count) { float x = (lane - 1) * 3.1f; foreach (var w in rows) if (!w.grand && Mathf.Abs(w.x - x) < 2 && w.b.Count > 0 && w.b[^1].p.y < -H / 2 + (count - 1) * GAP + R * 4) return true; return false; }
        /// <summary>The great garland: an open ring that bursts from its top down both sides, if the strangers are out of it first.</summary>
        void SendGrand()
        {
            grand = true; grands++; int arm = 6; var a = new List<int>(); int last = -1; for (int i = 0; i <= arm; i++) { int k; do k = rng.I(KINDS); while (k == last); a.Add(last = k); } var l = new List<int>(); for (int i = arm; i > 0; i--) l.Add(a[i]); l.Add(a[0]); for (int i = 1; i <= arm; i++) l.Add(a[i]);
            for (int s = 0; s < Mathf.Min(3, grands); s++) { int at = 2 + rng.I(l.Count - 3); int k = 0; for (int tries = 0; tries < 12; tries++) { k = rng.I(KINDS); if (k != l[at - 1] && k != l[at]) break; } l.Insert(at, k); }
            var w = new Row { size = l.Count, grand = true, id = ++ids, seat = new Vector2[l.Count] }; for (int i = 0; i < l.Count; i++) { float u = (i + .5f) / l.Count, ang = Mathf.Lerp(-Mathf.PI * .5f - .32f, -Mathf.PI * 2.5f + .32f, u); w.seat[i] = new Vector2(Mathf.Cos(ang) * 3.85f, Mathf.Sin(ang) * 3.85f - .4f); w.b.Add(new Balloon { kind = l[i], id = ++ids, born = t, p = w.seat[i] - Vector2.up * (H * .8f + 2) }); if (i > 0) w.pull.Add(0); } rows.Add(w); events.Add(new Event { e = Ev.Grand, n = l.Count });
        }

        /// <summary>The balloon a touch means: the nearest one, a good finger's width around it.</summary>
        public Balloon Under(Vector2 at, out Row row, out int index)
        {
            Balloon best = null; row = null; index = -1; float d = R * 1.5f; foreach (var w in rows) for (int i = 0; i < w.b.Count; i++) { float q = (w.b[i].p - at).magnitude; if (q < d && w.b[i].p.y > -H / 2 - R * .5f) { d = q; best = w.b[i]; row = w; index = i; } } return best;
        }
        public bool Tap(Vector2 at)
        {
            if (over) return false; taps++; if (Under(at, out var w, out int i) is not { } b) return false; if (i > 0 && w.pull[i - 1] > 0 || i < w.pull.Count && w.pull[i] > 0) return true; /* the ribbon is snapping shut there: a second tap at once must not break the chain */ w.chain = 0; Gain(1, b, Ev.Tap, 0); Out(w, i); Cleared(w); return true;
        }
        void Gain(int n, Balloon b, Ev e, int link) { int p = e == Ev.Tap ? 1 : n * party; points += p; popped++; events.Add(new Event { e = e, at = b.p, kind = b.kind, n = link, pts = p }); foreach (var w in rows) foreach (var o in w.b) if (o != b) { var d = o.p - b.p; float m = d.magnitude; if (m < 3.4f && m > .01f) o.v += d / m * (3.4f - m) * 1.5f; } }
        /// <summary>Takes balloon i off its ribbon; the piece left between its neighbours snaps shut.</summary>
        static void Out(Row w, int i) { w.b.RemoveAt(i); if (w.pull.Count == 0) return; if (i == 0) w.pull.RemoveAt(0); else if (i == w.b.Count) w.pull.RemoveAt(i - 1); else { w.pull.RemoveAt(i); w.pull[i - 1] = 1e-4f; } }
        void Cleared(Row w)
        {
            if (w.b.Count > 0 || w.lost) return; if (w.pulled == 0) { Down(); return; } clears++; int p = w.pulled * party * (w.grand ? 2 : 1); points += p; events.Add(new Event { e = Ev.Clear, n = w.size, pts = p, at = last });
            if (w.pulled * 2 >= w.size && party < MAXPARTY && ++lamps >= Need) { lamps = 0; party++; events.Add(new Event { e = Ev.Party, n = party }); }
        }
        void Down() { lamps = 0; if (party > 1) { party--; events.Add(new Event { e = Ev.Party, n = -party }); } }
        Vector2 last;

        public void Step(float dt)
        {
            if (over) return; int n = Mathf.Max(1, Mathf.CeilToInt(dt / .0085f)); for (int i = 0; i < n && !over; i++) Tick(dt / n);
        }
        void Tick(float dt)
        {
            t += dt; wait -= dt; int cap = t < 7 ? 1 : t < 34 ? 2 : 3, live = 0; foreach (var w in rows) if (w.b.Count > 0) live++;
            if (t < RUN - 5) { if (live < cap && wait <= 0) Send(); } else if (live == 0 && Left > 5 || t >= RUN + .5f && !grand) SendGrand(); else if (grand && live == 0 && Left > 1.8f) Send(); // a last small one instead of an empty sky
            foreach (var w in rows) Move(w, dt); rows.RemoveAll(w => w.b.Count == 0); if (t >= RUN + GRAND) { bool busy = false; foreach (var w in rows) foreach (float p in w.pull) if (p > 0) busy = true; if (!busy) { over = true; events.Add(new Event { e = Ev.Over }); } }
        }
        void Move(Row w, float dt)
        {
            if (w.b.Count == 0) return; bool snapping = false; foreach (float p in w.pull) if (p > 0) snapping = true; w.hang = Mathf.MoveTowards(w.hang, snapping ? 1 : 0, dt * (snapping ? 9 : 2.5f)); float up = w.speed * (1 - .75f * w.hang); if (!w.grand) { if (w.b[^1].p.y < -H / 2 + R) up = Mathf.Max(up, 7.5f); foreach (var o in rows) if (o != w && !o.grand && o.b.Count > 0 && Mathf.Abs(o.x - w.x) < 2 && o.b[^1].p.y > w.b[0].p.y) { float room = o.b[^1].p.y - w.b[0].p.y - R * 2.2f; if (room < 1.5f) up = Mathf.Min(up, Mathf.Max(0, o.b[^1].v.y + room)); } }
            for (int i = 0; i < w.b.Count; i++)
            {
                var b = w.b[i]; Vector2 want; if (w.grand) { int s = w.size > 1 ? Mathf.Clamp(Mathf.RoundToInt(i * (w.size - 1f) / Mathf.Max(1, w.b.Count - 1)), 0, w.size - 1) : 0; want = snapping ? b.v * .2f : (w.seat[s] - b.p) * 2.2f; if (want.magnitude > 14) want *= 14 / want.magnitude; }
                else want = new Vector2((w.x + Mathf.Sin(t * 1.1f + w.sway + i * .7f) * .35f - b.p.x) * 1.6f, up); b.v += (want - b.v) * Mathf.Min(1, dt * (w.grand ? 5 : 3.2f)); b.p += b.v * dt; b.squash = Mathf.MoveTowards(b.squash, 0, dt * 4);
            }
            // the ribbon: a loose piece only holds, a snapping one pulls its two ends together
            for (int k = 0; k < 5; k++) for (int i = 0; i + 1 < w.b.Count; i++)
            {
                Balloon a = w.b[i], c = w.b[i + 1]; var d = c.p - a.p; float m = Mathf.Max(.001f, d.magnitude), len = GAP; if (w.pull[i] > 0) { if (k == 0) w.pull[i] += dt; len = Mathf.Lerp(Mathf.Max(GAP, m), R * 1.9f, Mathf.Clamp01(w.pull[i] / SNAP)); if (m <= len) len = m; } else if (!w.grand && m < GAP * .94f) len = GAP * .94f; else if (m <= GAP * 1.02f) continue;
                var f = d / m * (m - len) * .5f; a.p += f; c.p -= f; a.v += f / dt * .10f; c.v -= f / dt * .10f;
            }
            for (int i = 0; i + 1 < w.b.Count; i++) if (w.pull[i] >= SNAP * .85f && ((w.b[i].p - w.b[i + 1].p).magnitude < R * 2.02f || w.pull[i] > SNAP * 3))
            {
                Balloon a = w.b[i], c = w.b[i + 1]; if (a.kind != c.kind) { w.pull[i] = 0; a.squash = c.squash = 1; events.Add(new Event { e = Ev.Bump, at = (a.p + c.p) / 2, kind = a.kind }); continue; }
                w.chain++; w.pulled += 2; w.linked = true; longest = Mathf.Max(longest, w.chain); last = (a.p + c.p) / 2; w.b.RemoveAt(i + 1); w.pull.RemoveAt(i); Gain(2 * w.chain, a, Ev.Link, w.chain); Gain(2 * w.chain, c, Ev.Link, w.chain); Out(w, i); Cleared(w); break;
            }
            if (w.grand) return; while (w.b.Count > 0 && w.b[0].p.y > H / 2 + R) { var b = w.b[0]; away++; w.lost = true; Out(w, 0); events.Add(new Event { e = Ev.Away, at = b.p, kind = b.kind }); Down(); }
        }
    }

    /// <summary>The hands that play it: the preview's own, and the ones that measure the game.</summary>
    public sealed class FoilHand
    {
        readonly string who; readonly Rng rng; float wait; readonly Dictionary<int, float> seen = new(); public FoilHand(string who, int seed) { this.who = who; rng = new Rng(seed); wait = .5f; }
        /// <summary>How many pairs burst if balloon i goes first.</summary>
        public static int Links(List<int> k, int i) { int a = i - 1, b = i + 1, n = 0; while (a >= 0 && b < k.Count && k[a] == k[b]) { n++; a--; b++; } return n; }
        static readonly List<int> kinds = new();
        /// <summary>The best balloon of a ribbon to pop first, looking `deep` taps ahead: what it is worth in points.</summary>
        static float Best(List<int> k, int deep, out int at) { at = -1; float top = -1; for (int i = 0; i < k.Count; i++) { int n = Links(k, i); float v = 1 + 2 * n * (n + 1) + (k.Count == 2 * n + 1 ? k.Count : 0); if (deep > 1 && k.Count > 2 * n + 1) { var r = new List<int>(k); r.RemoveRange(i - n, 2 * n + 1); v += .92f * Best(r, deep - 1, out _); } if (v > top) { top = v; at = i; } } return Mathf.Max(0, top); }
        public Vector2? Next(FoilRules G, float dt)
        {
            if (who == "idle" || (wait -= dt) > 0) return null; FoilRules.Row pick = null; int at = -1; float top = 0; float edge = -G.H / 2;
            foreach (var w in G.rows)
            {
                bool busy = false; foreach (float p in w.pull) if (p > 0) busy = true; if (busy || w.b.Count == 0) continue; int vis = 0; foreach (var b in w.b) if (b.p.y > edge + .3f && b.p.y < G.H / 2) vis++; if (vis == 0) continue;
                if (who == "hasty") { int i = rng.I(w.b.Count); if (w.b[i].p.y < edge + .3f) continue; float v = rng.F() + .01f; if (v > top) { top = v; pick = w; at = i; } continue; }
                bool whole = vis == w.b.Count, late = w.b[0].p.y > G.H / 2 - 3.2f; if (!whole && !late) continue; if (!seen.TryGetValue(w.id, out float since)) seen[w.id] = since = G.t; float look = who == "learned" ? .22f + .035f * w.b.Count : .7f + .13f * w.b.Count; if (G.t - since < look) continue;
                kinds.Clear(); foreach (var b in w.b) kinds.Add(b.kind); float worth; int k; if (who == "learned") worth = Best(new List<int>(kinds), 3, out k); else { worth = Best(new List<int>(kinds), 1, out k); if (rng.Chance(.38f)) k = rng.I(kinds.Count); } worth += (w.b[0].p.y + G.H / 2) * .8f; if (w.b[k].p.y < edge + .3f) continue; if (worth > top) { top = worth; pick = w; at = k; }
            }
            if (pick == null) return null; if (who != "hasty") seen[pick.id] = G.t; wait = (who == "learned" ? .24f : who == "novice" ? .55f : .2f) * rng.R(.8f, 1.3f); return pick.b[at].p + pick.b[at].v * .02f + new Vector2(rng.G(), rng.G()) * (who == "learned" ? .1f : .22f);
        }
    }
}
