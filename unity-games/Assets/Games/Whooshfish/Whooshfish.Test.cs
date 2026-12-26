#if UNITY_EDITOR
using System;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: `shot game=Whooshfish check=Press` and `check=Boings`.</summary>
    public sealed partial class Whooshfish
    {
        void Alone(Vector2 at) { seedOverride = 5; Restart(false); Sim(1 / 60f); things.Clear(); went = true; foam = -500; p = at; v = Vector2.zero; built = 1000; }
        /// <summary>How long after a sting the first whoosh comes when the player presses again after r seconds, holds .8 s, lets go .15 s and presses again.</summary>
        public void Press(Action<string> log)
        {
            autoplay = false; string s = ""; foreach (float r in new[] { -1f, .1f, .2f, .3f, .4f, .5f, .6f })
            {
                Alone(new Vector2(0, 50)); bool down = r < 0; if (down) { Send(Bridge.Ev.Down, 200, 300); Sim(1 / 60f); } Add(Is.Urchin, 0, p.y + .3f, .5f); for (int i = 0; i < 30 && stun <= 0; i++) Sim(1 / 60f); things.Clear(); float t0 = T, at = -1; bool was = down;
                for (float t = 0; t < 4 && at < 0; t = T - t0) { bool want = r < 0 ? t < .9f || t > 1.05f && t < 1.85f || t > 2 : t >= r && Mathf.Repeat(t - r, .95f) < .8f; if (want != was) { was = want; Send(want ? Bridge.Ev.Down : Bridge.Ev.Up, 200, 300); } Sim(1 / 60f); if (blown) at = T - t0; } if (was) Send(Bridge.Ev.Up, 200, 300); s += $" {(r < 0 ? "held" : r.ToString("0.0"))}: {at:0.00};";
            }
            log("PRESS after a sting, first whoosh after:" + s);
        }
        public static int boings; partial void Boinged() { boings++; }
        /// <summary>How often one jellyfish throws the fish in one pass.</summary>
        public void Boings(Action<string> log)
        {
            autoplay = false; foreach (float hz in new[] { 30f, 60f, 120f }) { string s = ""; for (int k = 0; k < 3; k++) { Alone(new Vector2(0, k == 2 ? 54 : 48.4f)); Add(Is.Jelly, 0, 50, .7f, .5f); if (k == 0) { v = new Vector2(0, 16); blown = true; } if (k == 1) { v = new Vector2(0, 2.5f); blown = true; } boings = 0; for (float t = 0; t < 1.6f; t += 1 / hz) { if (k == 1 && boings == 0) { v = new Vector2(0, 2.5f); blown = true; } if (k == 2 && boings == 0) v = new Vector2(0, -3); Sim(1 / hz); } s += $" {(k == 0 ? "whoosh from below" : k == 1 ? "slowly from below" : "falling on top")} {boings};"; } log($"BOINGS at {hz}:{s}"); }
        }
    }
}
#endif
