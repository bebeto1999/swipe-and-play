#if UNITY_EDITOR
using System;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: `shot game=TickTrot check=Circle`: does a leap land where the circle shows a back? `check=Jumps`: the biggest step of the mouse and of the toys in one frame.</summary>
    public sealed partial class TickTrot
    {
        /// <summary>Lifts .2 to .7 s after the circle finds a back, and does not steer in the air. Counts what happened to leaps that began with a back, or a gold key, under the circle.</summary>
        public void Circle(Action<string> log)
        {
            autoplay = false; var n = new int[8]; var fell = new int[8]; int gold = 0, dull = 0; var sw = System.Diagnostics.Stopwatch.StartNew();
            for (int run = 0; run < 900 && sw.Elapsed.TotalSeconds < 40; run++)
            {
                var q = new Rng(run + 3); seedOverride = 11 + run * 7; Restart(false); Send(Bridge.Ev.Down, 206, 300); Send(Bridge.Ev.Move, 218, 300); Send(Bridge.Ev.Move, 206, 300); float seen = -1, wait = q.R(.2f, .7f), up = -1; bool flying = false, back = false, key = false; int kind = 0, was = 0; float off = 0; Toy goal = null;
                for (float t = 0; t < 60 && !ended; t += 1 / 60f)
                {
                    Sim(1 / 60f); if (rescue > 0) { flying = false; seen = -1; continue; } Mark();
                    if (flying && !leaping) { flying = false; if (back && was < 8) { n[was]++; if (sinceLand > .1f) fell[was]++; } if (key && kind == 1 && sinceLand < .1f && was >= 4) { gold++; if (!on.wound) dull++; } }
                    if (leaping) { if (finger.held == false && leapT > .3f) { Send(Bridge.Ev.Down, 206, 300); Send(Bridge.Ev.Move, 206, 300); } continue; }
                    if (goal == null || goal.off || goal.z < on.z + Reach(on.kind) - 1) goal = toys.Where(o => !o.off && !o.ridden && o.z > on.z + Reach(on.kind) - .8f).OrderBy(o => o.z + Mathf.Abs(o.x - on.x)).FirstOrDefault(); if (goal != null && finger.held) { float d = Mathf.Clamp((X(goal) + off - want) / PX, -7, 7); Send(Bridge.Ev.Move, finger.pos.x + d, 300); }
                    if (!finger.held) { if (T - up > .2f) Send(Bridge.Ev.Down, 206, 300); continue; } if (markOn != null && sinceLand > .52f) { if (seen < 0) seen = T; } else seen = -1;
                    if (seen >= 0 && T - seen > wait) { was = leaps; back = markOn != null; key = markKey; kind = markOn.kind; Send(Bridge.Ev.Up, finger.pos.x, 300); up = T; seen = -1; wait = q.R(.2f, .7f); off = q.R(-1.6f, 1.6f); int l0 = leaps; Sim(1 / 60f); flying = leaping && leaps > l0; if (flying) want = m.x; }
                }
            }
            log($"CIRCLE leaps that began with a back under the circle and fell: {string.Join(", ", n.Select((x, i) => $"leap {i + 1}: {fell[i]} of {x}"))}; gold circle on a duck without a key {dull} of {gold}");
        }
        /// <summary>A pause in the first three leaps, then a touch: does a lift at the first LIFT NOW! really leap? And two thumbs: the second steers on when the first is lifted, and only the last one leaps.</summary>
        public void Back(Action<string> log)
        {
            autoplay = false; string whys = ""; int shown = 0, dead = 0, early = 0, thumbs = 0, stuck = 0, sprung = 0; for (int run = 0; run < 400; run++)
            {
                var q = new Rng(run + 5); seedOverride = 11 + run * 7; Restart(false); bool two = run % 2 == 1; Send(Bridge.Ev.Down, 206, 300); Send(Bridge.Ev.Move, 226, 300); Sim(1 / 60f); Send(Bridge.Ev.Move, 206, 300); float at = q.R(.4f, 1.4f); while (T < at && !ended) Sim(1 / 60f); if (ended || leaping || rescue > 0) continue;
                if (two) { thumbs++; Send(Bridge.Ev.Down2, 300, 400); Sim(1 / 60f); Send(Bridge.Ev.Up, 206, 300); Sim(1 / 60f); if (leaping) { sprung++; continue; } float w0 = want; Send(Bridge.Ev.Move2, w0 > 0 ? 270 : 330, 400); Sim(1 / 60f); if (Mathf.Abs(want - w0) < .1f) stuck++; continue; }
                Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 12; i++) { Sim(1 / 60f); if (LiftNow) early++; } Send(Bridge.Ev.Down, 206, 300); Sim(1 / 60f); if (LiftNow) early++; Send(Bridge.Ev.Move, 216, 300); Sim(1 / 60f); if (LiftNow) early++; Send(Bridge.Ev.Move, 206, 300);
                for (int i = 0; i < 240 && !ended && !leaping && rescue <= 0; i++) { Sim(1 / 60f); Mark(); if (!LiftNow) continue; shown++; int l0 = leaps; Send(Bridge.Ev.Up, 206, 300); Sim(1 / 60f); if (leaps == l0) { dead++; whys += $" [run {run}: leaps {leaps}, since landing {sinceLand:0.00}, held {finger.heldTime:0.00} of {least:0.00}, target {Under(on.x, on.z + Reach(on.kind), Help, AIR, out _, out _) != null}, rescue {rescue:0.0}, ended {ended}]"; } break; }
            }
            log($"BACK after a pause LIFT NOW! came {shown} times, {dead} lifts at it did nothing, {early} times it stood there before the touch counted; two thumbs {thumbs} times: {sprung} leaps when the first was lifted, {stuck} times the second did not steer{whys}"); seedOverride = 0;
        }
        /// <summary>After the end, once the rug stands still: how far do the toys still slide sideways before the card comes?</summary>
        public void After(Action<string> log)
        {
            float most = 0; int ducks = 0; autoplay = true; for (int run = 0; run < 40; run++) { clumsy = 2; seedOverride = 9 + run * 5; Restart(false); for (float t = 0; t < 200 && !(ended && endT > .72f); t += 1 / 60f) Sim(1 / 60f); if (!ended) continue; var was = toys.ToDictionary(o => o, o => X(o)); ducks += toys.Count(o => o.kind == 1 && !o.off); for (int i = 0; i < 50; i++) { Sim(1 / 60f); foreach (var o in toys) if (was.TryGetValue(o, out float x)) most = Mathf.Max(most, Mathf.Abs(X(o) - x)); } }
            clumsy = 0; autoplay = false; log($"AFTER 40 ends with {ducks} ducks ahead: the furthest a toy still slides sideways {most:0.00} m");
        }
        /// <summary>The demo player and a careless one: the biggest step in height of the mouse and the biggest sideways step of a toy between two frames.</summary>
        public void Jumps(Action<string> log)
        {
            float up = 0, side = 0, late = 0; int ups = 0, sides = 0, lates = 0, frames = 0; var was = new System.Collections.Generic.Dictionary<Toy, float>(); autoplay = true;
            for (int run = 0; run < 60; run++) { clumsy = 1 + run % 3; seedOverride = 9 + run * 5; Restart(false); was.Clear(); float y = m.y; bool r0 = false; for (float t = 0; t < 40; t += 1 / 60f) { if (ended && endT > 4) break; float v0 = leaping ? 0 : 0; Sim(1 / 60f); frames++; float d = Mathf.Abs(m.y - y); if (!ended && d > .22f + v0) { if (d > up) up = d; ups++; } y = m.y; foreach (var o in toys) { float x = X(o); if (was.TryGetValue(o, out float b) && Mathf.Abs(x - b) > .25f) { sides++; side = Mathf.Max(side, Mathf.Abs(x - b)); } was[o] = x; } if (ended && endT > .8f) foreach (var b in blocks) { lates++; } r0 = rescue > 0; _ = r0; late = 0; } }
            clumsy = 0; autoplay = false; log($"JUMPS {frames} frames: mouse moved over .22 m in height {ups} times, most {up:0.00}; a toy moved over .25 m sideways {sides} times, most {side:0.00}; blocks still about after the end {lates}, last {late}");
        }
    }
}
#endif
