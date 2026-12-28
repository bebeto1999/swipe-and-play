using UnityEngine;

namespace Sap
{
    /// <summary>Push two alike together and they are one of a higher rank; blow the horn and they march. Battle follows battle until one is lost. The rules are in ArmyRules (the first version's) and ArmyRun (what is new), what it looks and sounds like in ArmyMerge.Look.</summary>
    public sealed partial class ArmyMerge : Game
    {
        ArmyRules R; int level; float think; System.Random dice;
        /// <summary>For the harness: a run begins so many seconds in, played by the demo.</summary>
        public static float from = 0;
        public override string Hand => "drag"; protected override float OverDelay => 3.0f;
        // ------------------------------------------------------------------ the thumbs: each may carry somebody or press
        struct Hold { public bool on; public int tile; public Vector2 at, start; } readonly Hold[] f = new Hold[2]; int picked = -1; float pressS, pressA, pressH;
        protected override void Halted() { f[0] = f[1] = default; }
        static ArmyRules.Kind Sol => ArmyRules.Kind.Soldier; static ArmyRules.Kind Arc => ArmyRules.Kind.Archer;
        /// <summary>The tile under a point of the picture (from above), or -1.</summary>
        int TileAt(Vector2 p) { int best = -1; float bd = 1e9f; for (int i = 0; i < ArmyRules.TILES; i++) { var t = At(ArmyRules.Tile(true, i)); float dx = Mathf.Abs(p.x - t.x) / (SX * .74f), dy = Mathf.Abs(p.y - (t.y - 20 * Size)) / (KY * .80f + 6), d = Mathf.Max(dx, dy); if (d < 1.05f && d < bd) { bd = d; best = i; } } return best; }
        /// <summary>Whose body is under a point of the picture? A thumb goes for the shield, not for the feet, and the shield of one row lies over the tiles of the row in front.</summary>
        int BodyAt(Vector2 p) { int best = -1; float bd = 1e9f; for (int i = 0; i < ArmyRules.TILES; i++) if (R.grid[i] != null) { var t = At(ArmyRules.Tile(true, i)); float dx = Mathf.Abs(p.x - t.x) / (SX * .78f), dy = Mathf.Abs(p.y - (t.y - 42 * Size)) / (KY * .7f + 26 * Size), d = Mathf.Sqrt(dx * dx + dy * dy); if (dx < 1 && dy < 1 && d < bd) { bd = d; best = i; } } return best; }
        /// <summary>Where the one in the hand would be put down: his own tile moved as far as the thumb has moved; a twin near by draws him a little.</summary>
        int DropAt(Hold h) { if (h.at.y > Hud.H - 92) return -1; var u = R.grid[h.tile]; var q = At(ArmyRules.Tile(true, h.tile)) + h.at - h.start; int best = -1; float bd = 1e9f; for (int i = 0; i < ArmyRules.TILES; i++) { var t = At(ArmyRules.Tile(true, i)); float d = Mathf.Max(Mathf.Abs(q.x - t.x) / (SX * .74f), Mathf.Abs(q.y - t.y) / (KY * .80f + 6)); if (d > 1.15f) continue; var v = R.grid[i]; if (v != null && v != u && u != null && v.kind == u.kind && v.tier == u.tier) d -= .3f; if (d < bd) { bd = d; best = i; } } return best; }
        void Land(int i, Vector2 p)
        {
            f[i] = new Hold { on = true, tile = -1, at = p, start = p }; if (p.y > Hud.H - 100) { if (p.x < 136) Buy(Sol); else if (p.x > 276) Buy(Arc); else Horn(); return; } int t = BodyAt(p); if (t < 0) t = TileAt(p); if (t < 0) { picked = -1; return; } if (R.grid[t] != null) { if (!(f[1 - i].on && f[1 - i].tile == t)) f[i].tile = t; return; } if (picked >= 0) { R.Move(picked, t); picked = -1; } }
        void Buy(ArmyRules.Kind k) { if (k == Sol) pressS = 1; else pressA = 1; R.Buy(k); } void Horn() { pressH = 1; if (!R.Horn()) Snd.Play((int)Sfx.No, .4f); }
        void Lift(int i) { var h = f[i]; f[i] = default; if (h.tile < 0 || R.grid[h.tile] == null) return; int t = DropAt(h); if ((h.at - h.start).magnitude < 14) { /* tap and tap: the first goes to the second */ if (picked >= 0 && picked != h.tile && R.grid[picked] != null) { R.Move(picked, h.tile); picked = -1; } else picked = picked == h.tile ? -1 : h.tile; return; } picked = -1; if (t >= 0) R.Move(h.tile, t); }
        void Thumbs() { foreach (var e in touches) { int i = e.type >= Bridge.Ev.Down2 ? 1 : 0; var p = new Vector2(e.x, Hud.H - e.y); switch (i == 1 ? e.type - 10 : e.type) { case Bridge.Ev.Down: Land(i, p); break; case Bridge.Ev.Move: if (f[i].on) f[i].at = p; break; case Bridge.Ev.Up: if (f[i].on) { f[i].at = p; Lift(i); } break; default: f[i] = default; break; } } for (int i = 0; i < 2; i++) if (f[i].tile >= 0 && f[i].on && R.grid[f[i].tile] == null) f[i].tile = -1; if (picked >= 0 && R.grid[picked] == null) picked = -1; }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 7 : rng.I(1 << 20) + 1; R = ArmyRules.Open((uint)seed); dice = new System.Random(seed); f[0] = f[1] = default; picked = -1; pressS = pressA = pressH = 0; think = 1; level = 1; float t = preview ? 30 : from; for (float s = 0; s < t && !Lost; s += .05f) { Demo(.05f); R.Tick(.05f); R.events.Clear(); } LookBegin();
        }
        bool Lost => R.phase == ArmyRules.Phase.Over && !R.won;
        /// <summary>What a good player does: twins together, buy what the purse gives, then the horn.</summary>
        void Demo(float dt)
        {
            if ((think -= dt) > 0) return; think = .55f; if (R.Twins() is { } m) { R.Move(m.a, m.b); return; } if (R.phase == ArmyRules.Phase.Over) return; var k = dice.NextDouble() < .35 ? Arc : Sol; if (R.coins >= R.Price(k) && R.Buy(k)) { if (k == Sol) pressS = 1; else pressA = 1; return; } if (R.phase == ArmyRules.Phase.Plan || R.Reserves > 0) { pressH = 1; R.Horn(); }
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (T > .8f || preview) Demo(dt); } else Thumbs(); if (dt > 0 && (began |= Bot || R.events.Count > 0 || touches.Count > 0)) { if (R.phase == ArmyRules.Phase.Plan && R.clock <= dt) for (int i = 0; i < 2; i++) if (f[i].on && f[i].tile >= 0) { /* the horn blows by itself: whoever is in the hand is put down first */ picked = -1; Lift(i); picked = -1; } R.Tick(dt); } if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.level; if (!Lost) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
        bool began;
    }
}
