#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that steer with a real thumb on the glass, as well as people do; and `check=Thumb`: does the painter go where the thumb means?</summary>
    public sealed partial class PaintGrab
    {
        System.Random hand; float next, wait; bool down; Vector2 mid; double aim;
        void Turn(double a) { var o = new Vector2(Mathf.Cos((float)a), -Mathf.Sin((float)a) * Mathf.Sin(TILT * Mathf.Deg2Rad)) * STICK; if (!down) { mid = new Vector2(230, Hud.H * .80f); down = true; Thumb(Bridge.Ev.Down, mid); mid -= new Vector2(Mathf.Cos((float)R.me.ang), -Mathf.Sin((float)R.me.ang)) * (STICK * .5f); } Thumb(Bridge.Ev.Move, mid + o); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "random" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); next = 0; wait = .7f; down = false; return true; } if (who == "idle" || R.over || (wait -= 1 / 60f) > 0) return true; if (!R.me.alive) { if (down) { Thumb(Bridge.Ev.Up, mid); down = false; } return true; }
            R.care = who == "learned" ? 6 : who == "human" ? 5 : who == "novice" ? 3 : 2; double w = R.Painter(who switch { "learned" => 1, "human" => .95, "novice" => .7, _ => 1.5 }, who != "novice"); if (R.t < next) return true; next = (float)R.t + (who switch { "learned" => .1f, "human" => .18f, "novice" => .35f, "hasty" => .25f, _ => .6f }) * (.6f + .8f * (float)hand.NextDouble()); aim = who == "random" ? hand.NextDouble() * 6.28 : w + (hand.NextDouble() - .5) * (who switch { "learned" => .1, "human" => .3, "novice" => .8, _ => .5 }); Turn(aim); return true;
        }
        void Thumb(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } double Off(double a) => System.Math.Abs(Mathf.DeltaAngle((float)(a * 57.29578), (float)(R.me.want * 57.29578)));
            Restart(false); Go(300); Ok("waits for the first touch", !began && R.t == 0); float worst = 0; for (int i = 0; i < 16; i++) { Restart(false); down = false; double a = i * System.Math.PI / 8; Turn(a); Go(2); worst = Mathf.Max(worst, (float)Off(a)); } Ok($"the stick (off by {worst:0.0} degrees at most)", worst < 3);
            worst = 0; for (int i = 0; i < 12; i++) { Restart(false); Go(1); double a = i * System.Math.PI / 6; var to_ = Seen(new Vector3((float)(R.me.x + 5 * System.Math.Cos(a)), 0, (float)(R.me.y + 5 * System.Math.Sin(a)))); if (Hud.H - to_.y < Hud.H * LOW) continue; Thumb(Bridge.Ev.Down, to_); Go(2); worst = Mathf.Max(worst, (float)Off(a)); Thumb(Bridge.Ev.Up, to_); Go(2); } Ok($"a tap on a place (off by {worst:0.0})", worst < 8);
            Restart(false); down = false; Turn(0); Go(5); Thumb(Bridge.Ev.Down2, new Vector2(80, Hud.H * .8f)); Go(2); Thumb(Bridge.Ev.Up, mid); Go(2); Thumb(Bridge.Ev.Move2, new Vector2(80, Hud.H * .8f - 90)); Go(2); Ok("a change of thumbs steers on", Off(System.Math.PI / 2) < 45); Thumb(Bridge.Ev.Up2, new Vector2(80, Hud.H * .7f)); Go(20); Ok("goes straight on without a thumb", R.me.alive && began);
            Restart(false); down = false; Turn(0); Go(30); double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); Thumb(Bridge.Ev.Down, new Vector2(230, Hud.H * .8f)); Go(3); Ok("a touch goes on", R.t > t); log($"THUMB {Hud.H:0} high:{s}");
        }
        public void Steer(System.Action<string> log) => Thumb(log);
    }
}
#endif
