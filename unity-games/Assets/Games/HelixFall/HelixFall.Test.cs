#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that drag through real touch events, slow and inexact as people are; and `check=Drags`: does the glass do what the rules mean?</summary>
    public sealed partial class HelixFall
    {
        System.Random hand; int seen, bs; float from, aim, drift; bool careful, down; Vector2 at_;
        double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        void Slide(float deg) { at_.x -= deg / SENS; if (at_.x < 20 || at_.x > 392) { Thumb(Bridge.Ev.Up, at_); at_ = new Vector2(at_.x < 20 ? 380 : 30, Hud.H * .75f); Thumb(Bridge.Ev.Down, at_); return; } Thumb(Bridge.Ev.Move, at_); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); seen = bs = -1; from = aim = drift = 0; careful = true; down = false; at_ = new Vector2(206, Hud.H * .75f); return true; } if (who == "idle" || R.over) return true; if (!down) { if (t > .8f) { down = true; Thumb(Bridge.Ev.Down, at_); } return true; }
            const float DT = 1 / 60f; if (who == "hasty") { if (hand.NextDouble() < DT * 2) drift = (float)G() * 260; Slide(drift * DT); return true; } var (react, vmax, err, care) = who switch { "learned" => (.10, 420f, 6.0, .99), "human" => (.18, 300f, 11.0, .93), _ => (.30, 200f, 17.0, .75) };
            if (R.next != seen) { seen = R.next; from = t + (float)(react * (1 + .3 * G())); aim = (float)(err * G()); } if (R.bounces != bs) { bs = R.bounces; aim = (float)(err * G()); careful = hand.NextDouble() < care; } if (t >= from) Slide(Mathf.Clamp((float)R.Turn(vmax, careful, aim), -vmax * DT, vmax * DT)); return true;
        }
        public void Drags(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } var p = new Vector2(206, Hud.H * .75f);
            Restart(false); double a = R.ang; Go(60 * 30); Ok("bounces on without losing water before the first touch", !R.over && R.water == 1 && R.passed == 0 && R.ang == a); Thumb(Bridge.Ev.Down, p); Go(2); Thumb(Bridge.Ev.Move, p + Vector2.right * 40); Go(2); Ok("a drag to the right turns the front to the right", System.Math.Abs(R.ang - (a - 22)) < .01); Thumb(Bridge.Ev.Down2, new Vector2(90, p.y)); Go(1); Thumb(Bridge.Ev.Up, p + Vector2.right * 40); Go(1); Thumb(Bridge.Ev.Move2, new Vector2(110, p.y)); Go(1); Ok("the other thumb turns on", System.Math.Abs(R.ang - (a - 33)) < .01); Thumb(Bridge.Ev.Up2, new Vector2(110, p.y));
            Restart(false); Thumb(Bridge.Ev.Down, p); Go(4); double y = R.y; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", System.Math.Abs(R.y - y) < .6); Thumb(Bridge.Ev.Down, p); Go(20); Ok("a touch goes on", System.Math.Abs(R.y - y) > .01); Go(60 * 60); Ok("whoever only watches runs dry", R.over); log($"DRAGS {Hud.H:0} high:{s}");
        }
    }
}
#endif
