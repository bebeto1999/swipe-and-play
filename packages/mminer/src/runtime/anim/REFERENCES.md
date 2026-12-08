# Animation library references

Key poses for the core clips were read off Eadweard Muybridge's motion studies (*Animal
Locomotion*, 1887; public domain), viewed on Wikimedia Commons. Only angles and timing were taken
from them (thigh swing, knee bend at contact vs passing, arm swing, torso lean, bob, stance width);
no image is copied or shipped. The stick-figure preview (scripts/anim-preview.html) was compared
with the plates side by side.

| Reference (Wikimedia Commons) | What was taken | Clips calibrated |
|---|---|---|
| [A man walking, photogravure after Muybridge, 1887 (Wellcome V0048750)](https://commons.wikimedia.org/wiki/File:A_man_walking._Photogravure_after_Eadweard_Muybridge,_1887._Wellcome_V0048750.jpg) | Thigh ~24 deg forward / ~14 back at contact (forward bias), straight knee at heel strike, trailing knee ~30-35 at push-off, swing knee ~60 at passing, small arm swing with soft elbows, near-upright torso | walk-normal and every walk variant built on it (library-locomotion.ts `WALK`), carry-box, push-cart, beam-walk |
| [A man running, photogravure after Muybridge, 1887 (Wellcome V0048619)](https://commons.wikimedia.org/wiki/File:A_man_running._Photogravure_after_Eadweard_Muybridge,_1887._Wellcome_V0048619.jpg) | Elbows ~85-90, arm swing up to ~55 forward / ~35 back, moderate lean | jog, run-normal, run variants (`RUN`), dribble-soccer |
| [Man in pelvis cloth running at a half-mile gait (rbm-QP301M8-1887-060)](https://commons.wikimedia.org/wiki/File:Man_in_pelvis_cloth_running_at_a_half-mile_gait_(rbm-QP301M8-1887-060).jpg) | Fast-run thigh range (~50 forward, ~30-35 back), swing knee 110-125, torso lean 10-16, flight phase | run-sprint, run-normal, run-uphill, hurdle |
| [Man in pelvis cloth jumping, standing broad jump (rbm-QP301M8-1887-163)](https://commons.wikimedia.org/wiki/File:Man_in_pelvis_cloth_jumping,_standing_broad_jump_(rbm-QP301M8-1887-163).jpg) | Deep load with chest over knees and arms swung back, full extension with arms thrown forward-up, knees tucked in flight, deep landing with arms forward | jump-basic, jump-start, land-soft, land-hard, jump-long, jump-tuck, jump-pike, jump-star, hop-frog |
| [A man high jumping, photogravure after Muybridge (Wellcome V0048644)](https://commons.wikimedia.org/wiki/File:A_man_high_jumping._Photogravure_after_Eadweard_Muybridge,_1_Wellcome_V0048644.jpg) | Lead knee driven high, trail leg tucked at the bar, arms raised high on landing, knees giving | jump-high, jump-rise, jump-apex, jump-running, catch-high |
| [A man throwing a ball, photogravure after Muybridge (Wellcome V0048665)](https://commons.wikimedia.org/wiki/File:A_man_throwing_a_ball._Photogravure_after_Eadweard_Muybridge_Wellcome_V0048665.jpg) | Wide stance, throwing arm cocked back and low with the front arm reaching, stride, whip through, finish folded over the front leg | throw, javelin, cricket-bowl, potion-throw |
| [Nude man playing football, drop kick (rbm-QP301M8-1887-300)](https://commons.wikimedia.org/wiki/File:Nude_man_playing_football,_drop_kick_(rbm-QP301M8-1887-300).jpg) | Kicking leg drawn back with knee ~90, swung through to near horizontal, torso leaning back, opposite arm forward for balance | kick, kick-power, kick-front |
| [Plate 279, Baseball; batting](https://commons.wikimedia.org/wiki/File:Plate_279,_Baseball;_batting_(4057432207).jpg) | Wide knees-bent stance, hands at the rear shoulder, ~90 deg combined hip and chest rotation through the swing, finish over the lead shoulder | bat-swing, golf-swing, hockey-shot, tennis-forehand, tennis-backhand |
| [Nude woman sitting down on a chair and opening a fan (rbm-QP301M8-1887-237)](https://commons.wikimedia.org/wiki/File:Nude_woman_sitting_down_on_a_chair_and_opening_a_fan_(rbm-QP301M8-1887-237).jpg) | Chest leans forward ~30 deg while the hips go back and down, upright once seated, thighs horizontal and knees ~90 | sit-down, sit-idle, sit-stand-up |
| [Two men boxing, photogravure after Muybridge (Wellcome V0048677)](https://commons.wikimedia.org/wiki/File:Two_men_boxing._Photogravure_after_Eadweard_Muybridge,_1887._Wellcome_V0048677.jpg) | Long staggered stance, lead arm fully extended on the punch, rear fist kept by the chin | punch-cross, punch-combo, boxing-jab, idle-guard (kit `guard`) |
| [Muybridge ascending stairs](https://commons.wikimedia.org/wiki/File:Muybridge_ascending_stairs.jpg) | Lead thigh lifted ~50, knee ~80-90, slight forward lean | climb-stairs |

Hand placements that touch the body (mouth, chin, eyes, ears, top of head, brow, heart, hips,
folded arms, palms together) were solved numerically against the preview skeleton instead of
estimated (see the pose constants in library-kit.ts).
