/* Patience: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_8jcvjkg","name":"Patience","mode":"2d","start":"s_es2ynas","scenes":[{"id":"s_es2ynas","name":"Menu","mode":"2d","look":"flat","objects":[{"id":"o_b69fq11","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":8.4,"near":0.1,"far":60,"clearColor":"#17714A","main":true}},{"id":"o_kt3tkau","name":"Baize","kind":"sprite","parent":null,"position":[0,0,-2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#17714A","width":12,"height":20},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The green baize table.","ignoreTaps":true},{"id":"o_jn5hsn3","name":"Baize band top","kind":"sprite","parent":null,"position":[0,4.75,-1.9],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0F5A39","width":12,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_nk45dti","name":"Stock slot","kind":"sprite","parent":null,"position":[-3.24,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The stock: tap it to draw.","ignoreTaps":true},{"id":"o_92skkfr","name":"Stock slot rim","kind":"sprite","parent":"o_nk45dti","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_4jzodd9","name":"Stock again","kind":"text","parent":null,"position":[-3.24,4.75,-0.3],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"text":{"text":"↻","size":0.9,"color":"#9BE3BC","align":"center"},"about":"Shown on an empty stock: tap to turn the waste over."},{"id":"o_eq9je44","name":"Waste slot","kind":"sprite","parent":null,"position":[-2.16,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The waste: drawn cards land here.","ignoreTaps":true},{"id":"o_8fcabjh","name":"Waste slot rim","kind":"sprite","parent":"o_eq9je44","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_y8vrp2d","name":"Foundation 1","kind":"sprite","parent":null,"position":[0,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♠: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_4owcr0o","name":"Foundation 1 rim","kind":"sprite","parent":"o_y8vrp2d","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_7ipmtud","name":"Foundation 1 mark","kind":"text","parent":"o_y8vrp2d","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_sgb0y4k","name":"Foundation 2","kind":"sprite","parent":null,"position":[1.08,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♥: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_fgnivag","name":"Foundation 2 rim","kind":"sprite","parent":"o_sgb0y4k","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_acyaru7","name":"Foundation 2 mark","kind":"text","parent":"o_sgb0y4k","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♥","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_7lad3w9","name":"Foundation 3","kind":"sprite","parent":null,"position":[2.16,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♦: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_2cwpk7h","name":"Foundation 3 rim","kind":"sprite","parent":"o_7lad3w9","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_xxpxhsd","name":"Foundation 3 mark","kind":"text","parent":"o_7lad3w9","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♦","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_gtzph0n","name":"Foundation 4","kind":"sprite","parent":null,"position":[3.24,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♣: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_u1bdvuz","name":"Foundation 4 rim","kind":"sprite","parent":"o_gtzph0n","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_iz73qma","name":"Foundation 4 mark","kind":"text","parent":"o_gtzph0n","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♣","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_zq0f77b","name":"Column 1","kind":"sprite","parent":null,"position":[-3.24,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_vmu8z7g","name":"Column 1 rim","kind":"sprite","parent":"o_zq0f77b","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_92kw5qf","name":"Column 1 mark","kind":"text","parent":"o_zq0f77b","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_q4ns1me","name":"Column 2","kind":"sprite","parent":null,"position":[-2.16,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_199mn3x","name":"Column 2 rim","kind":"sprite","parent":"o_q4ns1me","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_dro16ru","name":"Column 3","kind":"sprite","parent":null,"position":[-1.08,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_dokkp32","name":"Column 3 rim","kind":"sprite","parent":"o_dro16ru","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_onydccl","name":"Column 4","kind":"sprite","parent":null,"position":[0,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_u7eh62u","name":"Column 4 rim","kind":"sprite","parent":"o_onydccl","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_aka38j9","name":"Column 5","kind":"sprite","parent":null,"position":[1.08,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_vdefekj","name":"Column 5 rim","kind":"sprite","parent":"o_aka38j9","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_kcasc3b","name":"Column 6","kind":"sprite","parent":null,"position":[2.16,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_f5nj47p","name":"Column 6 rim","kind":"sprite","parent":"o_kcasc3b","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_9w0toxw","name":"Column 7","kind":"sprite","parent":null,"position":[3.24,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_y26phgw","name":"Column 7 rim","kind":"sprite","parent":"o_9w0toxw","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_p9ese0c","name":"Column 2 mark","kind":"text","parent":"o_q4ns1me","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_4c61f2t","name":"Column 3 mark","kind":"text","parent":"o_dro16ru","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_c60xdrg","name":"Column 4 mark","kind":"text","parent":"o_onydccl","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_vc95saw","name":"Column 5 mark","kind":"text","parent":"o_aka38j9","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_m4vf14r","name":"Column 6 mark","kind":"text","parent":"o_kcasc3b","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_2uv39y4","name":"Column 7 mark","kind":"text","parent":"o_9w0toxw","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_rlgzb2p","name":"Card","kind":"sprite","parent":null,"position":[0,-40,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#FFFDF7","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Template: a playing card. The Patience script makes 52 copies and paints rank and suit on them."},{"id":"o_txcgu4a","name":"Card edge","kind":"sprite","parent":"o_rlgzb2p","position":[0,-0.015,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#B8AE9C","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_492wibb","name":"Card court","kind":"sprite","parent":"o_rlgzb2p","position":[0,-0.2,0.004],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#F4D35E","width":0.8,"height":0.784},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_ap5pd78","name":"Card rank","kind":"text","parent":"o_rlgzb2p","position":[-0.22,0.42,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"A","size":0.5,"color":"#FFFFFF","align":"center"}},{"id":"o_4ooiu6i","name":"Card suit","kind":"text","parent":"o_rlgzb2p","position":[0.27,0.42,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.44,"color":"#FFFFFF","align":"center"}},{"id":"o_do3pgx9","name":"Card pip","kind":"text","parent":"o_rlgzb2p","position":[0,-0.2,0.012],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.86,"color":"#FFFFFF","align":"center"}},{"id":"o_78p4sb5","name":"Card back","kind":"sprite","parent":"o_rlgzb2p","position":[0,0,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#7A1F3D","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_yygpdky","name":"Card back inner","kind":"sprite","parent":"o_78p4sb5","position":[0,0,0.005],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#A8324F","width":0.86,"height":1.2599999999999998},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_jl4wcpw","name":"Card back band","kind":"sprite","parent":"o_78p4sb5","position":[0,0,0.007],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#C44A66","width":0.86,"height":0.12},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_qi0308m","name":"Card back gem","kind":"text","parent":"o_78p4sb5","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"✦","size":0.62,"color":"#F6C453","align":"center"}},{"id":"o_tfnm22q","name":"Showcase","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_j07xr6d","kind":"script","ref":"scr_58ix6y6","name":"Patience","on":true,"settings":{"seed":0,"draw":1,"view":1}}],"about":"Runs the Patience script as a showcase: it plays winnable deals by itself."},{"id":"o_76eiaqm","name":"Veil","kind":"primitive","parent":null,"position":[0,0,7.5],"rotation":[0,0,0],"scale":[12,20,0.02],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#0A3B26","gloss":0.3,"unlit":true,"opacity":0.42},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1},"about":"A soft veil over the showcase so the menu reads clearly.","ignoreTaps":true}],"rules":[{"id":"r_quddmaf","name":"Save","on":true,"when":[{"type":"varChanged","params":{"name":"saveTick"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"Wins, best scores and the next deal are kept on the device."},{"id":"r_bpkui0d","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_3uf66i1"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#17714A","horizon":"#17714A"},"post":{"enabled":true,"bloom":0.1,"bloomThreshold":0.9,"vignette":0.38,"saturation":1.05,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.25},"about":"The title: a winnable deal plays itself on the baize behind the menu."},{"id":"s_aj16ial","name":"Play","mode":"2d","look":"flat","objects":[{"id":"o_hacmnbb","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":8.4,"near":0.1,"far":60,"clearColor":"#17714A","main":true}},{"id":"o_9awc5hq","name":"Baize","kind":"sprite","parent":null,"position":[0,0,-2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#17714A","width":12,"height":20},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The green baize table.","ignoreTaps":true},{"id":"o_c9iffy0","name":"Baize band top","kind":"sprite","parent":null,"position":[0,4.75,-1.9],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0F5A39","width":12,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_r7tmiua","name":"Stock slot","kind":"sprite","parent":null,"position":[-3.24,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The stock: tap it to draw.","ignoreTaps":true},{"id":"o_xu6wdkn","name":"Stock slot rim","kind":"sprite","parent":"o_r7tmiua","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_a5oqiqg","name":"Stock again","kind":"text","parent":null,"position":[-3.24,4.75,-0.3],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"text":{"text":"↻","size":0.9,"color":"#9BE3BC","align":"center"},"about":"Shown on an empty stock: tap to turn the waste over."},{"id":"o_rujpg2e","name":"Waste slot","kind":"sprite","parent":null,"position":[-2.16,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The waste: drawn cards land here.","ignoreTaps":true},{"id":"o_y1k0k39","name":"Waste slot rim","kind":"sprite","parent":"o_rujpg2e","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_pjllzd8","name":"Foundation 1","kind":"sprite","parent":null,"position":[0,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♠: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_q1bejfh","name":"Foundation 1 rim","kind":"sprite","parent":"o_pjllzd8","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_bezd1d4","name":"Foundation 1 mark","kind":"text","parent":"o_pjllzd8","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_wfuke4z","name":"Foundation 2","kind":"sprite","parent":null,"position":[1.08,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♥: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_tpe1x3b","name":"Foundation 2 rim","kind":"sprite","parent":"o_wfuke4z","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_onix9vc","name":"Foundation 2 mark","kind":"text","parent":"o_wfuke4z","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♥","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_ipbsqsm","name":"Foundation 3","kind":"sprite","parent":null,"position":[2.16,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♦: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_phgkdim","name":"Foundation 3 rim","kind":"sprite","parent":"o_ipbsqsm","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_s9946b9","name":"Foundation 3 mark","kind":"text","parent":"o_ipbsqsm","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♦","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_13bt9u6","name":"Foundation 4","kind":"sprite","parent":null,"position":[3.24,4.75,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Foundation for ♣: build it from the ace up to the king.","ignoreTaps":true},{"id":"o_zr5tmxk","name":"Foundation 4 rim","kind":"sprite","parent":"o_13bt9u6","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_2dghrzy","name":"Foundation 4 mark","kind":"text","parent":"o_13bt9u6","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♣","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_q5x5gr8","name":"Column 1","kind":"sprite","parent":null,"position":[-3.24,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_e8sv2hb","name":"Column 1 rim","kind":"sprite","parent":"o_q5x5gr8","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_woifymx","name":"Column 1 mark","kind":"text","parent":"o_q5x5gr8","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.7,"color":"#8FD9B2","align":"center"},"ignoreTaps":true},{"id":"o_jcyzgy4","name":"Column 2","kind":"sprite","parent":null,"position":[-2.16,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_z0134wk","name":"Column 2 rim","kind":"sprite","parent":"o_jcyzgy4","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_jjnesgd","name":"Column 3","kind":"sprite","parent":null,"position":[-1.08,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_3laqdta","name":"Column 3 rim","kind":"sprite","parent":"o_jjnesgd","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_cmiczxp","name":"Column 4","kind":"sprite","parent":null,"position":[0,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_o4tv2jt","name":"Column 4 rim","kind":"sprite","parent":"o_cmiczxp","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ywz7q3s","name":"Column 5","kind":"sprite","parent":null,"position":[1.08,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_r6suvhk","name":"Column 5 rim","kind":"sprite","parent":"o_ywz7q3s","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_kbardvo","name":"Column 6","kind":"sprite","parent":null,"position":[2.16,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_w67gpji","name":"Column 6 rim","kind":"sprite","parent":"o_kbardvo","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_7av3pil","name":"Column 7","kind":"sprite","parent":null,"position":[3.24,2.9,-0.5],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#0E5034","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A column: build down in alternating colours; only a king goes into an empty column.","ignoreTaps":true},{"id":"o_vck8r9y","name":"Column 7 rim","kind":"sprite","parent":"o_7av3pil","position":[0,0,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8FD9B2","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ne1uhpk","name":"Column 2 mark","kind":"text","parent":"o_jcyzgy4","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_hnhkbhp","name":"Column 3 mark","kind":"text","parent":"o_jjnesgd","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_uvpbu8p","name":"Column 4 mark","kind":"text","parent":"o_cmiczxp","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_l9mfnjo","name":"Column 5 mark","kind":"text","parent":"o_ywz7q3s","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_xajfo8s","name":"Column 6 mark","kind":"text","parent":"o_kbardvo","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_3kkv16j","name":"Column 7 mark","kind":"text","parent":"o_7av3pil","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"K","size":0.6,"color":"#5DB88A","align":"center"},"ignoreTaps":true},{"id":"o_ucnwj1l","name":"Card","kind":"sprite","parent":null,"position":[0,-40,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#FFFDF7","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Template: a playing card. The Patience script makes 52 copies and paints rank and suit on them."},{"id":"o_nfvt73f","name":"Card edge","kind":"sprite","parent":"o_ucnwj1l","position":[0,-0.015,-0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#B8AE9C","width":1.06,"height":1.46},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_83uwegr","name":"Card court","kind":"sprite","parent":"o_ucnwj1l","position":[0,-0.2,0.004],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#F4D35E","width":0.8,"height":0.784},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_ntd6bjz","name":"Card rank","kind":"text","parent":"o_ucnwj1l","position":[-0.22,0.42,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"A","size":0.5,"color":"#FFFFFF","align":"center"}},{"id":"o_yx9tgue","name":"Card suit","kind":"text","parent":"o_ucnwj1l","position":[0.27,0.42,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.44,"color":"#FFFFFF","align":"center"}},{"id":"o_xe6nsrl","name":"Card pip","kind":"text","parent":"o_ucnwj1l","position":[0,-0.2,0.012],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"♠","size":0.86,"color":"#FFFFFF","align":"center"}},{"id":"o_1kg2ygi","name":"Card back","kind":"sprite","parent":"o_ucnwj1l","position":[0,0,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#7A1F3D","width":1,"height":1.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_0lkckyg","name":"Card back inner","kind":"sprite","parent":"o_1kg2ygi","position":[0,0,0.005],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#A8324F","width":0.86,"height":1.2599999999999998},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_cmf6got","name":"Card back band","kind":"sprite","parent":"o_1kg2ygi","position":[0,0,0.007],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#C44A66","width":0.86,"height":0.12},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_folg0fv","name":"Card back gem","kind":"text","parent":"o_1kg2ygi","position":[0,0,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"✦","size":0.62,"color":"#F6C453","align":"center"}},{"id":"o_1c7cjml","name":"Table","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_1c5c14z","kind":"script","ref":"scr_58ix6y6","name":"Patience","on":true,"settings":{"seed":0,"draw":0,"view":0}}],"about":"Runs the game: the Patience script. The Undo, Hint and New deal buttons call it."}],"rules":[{"id":"r_g7hndt8","name":"Save","on":true,"when":[{"type":"varChanged","params":{"name":"saveTick"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"Wins, best scores and the next deal are kept on the device."},{"id":"r_bh6sx6q","name":"Welcome","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"whoosh","volume":0.4}}],"group":"table"}],"hud":["sc_r7wi38q"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#17714A","horizon":"#17714A"},"post":{"enabled":true,"bloom":0.1,"bloomThreshold":0.9,"vignette":0.38,"saturation":1.05,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.25},"about":"The table: the Patience script deals 52 copies of the Card template and runs the game."}],"screens":[{"id":"sc_r7wi38q","name":"Patience HUD","kind":"hud","elements":[{"id":"e_8j2rytf","type":"text","text":"Score {score}","anchor":"top","align":"left","size":"normal","color":"#FFFFFF"},{"id":"e_so6143s","type":"text","text":"⏱ {clock}","anchor":"top","align":"center","size":"normal","color":"#F6C453"},{"id":"e_dktifea","type":"button","text":"II","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]},{"id":"e_bo4zq1c","type":"text","text":"Moves {moves}","anchor":"top","align":"right","size":"normal","color":"#FFFFFF"},{"id":"e_yxzq8jq","type":"button","text":"↶ Undo","anchor":"bottom","align":"left","color":"#2F7FB8","actions":[{"type":"callScript","params":{"target":"Table","method":"undo"}}]},{"id":"e_2aer6vx","type":"button","text":"💡 Hint","anchor":"bottom","align":"right","color":"#C4314B","actions":[{"type":"callScript","params":{"target":"Table","method":"hint"}}]}],"pausesGame":false},{"id":"sc_57myvxe","name":"Pause","kind":"overlay","elements":[{"id":"e_y3s8s04","type":"text","text":"Paused","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_616e6dy","type":"text","text":"{dealLabel}","anchor":"center","color":"#F6C453"},{"id":"e_lqt4stu","type":"text","text":"{cardsHome} / 52 cards home","anchor":"center","size":"small","color":"#D6F0E2"},{"id":"e_asxnywa","type":"button","text":"Resume","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_cgxu8ix","type":"button","text":"Restart this deal","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_1usdp6c","type":"button","text":"New deal","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"callScript","params":{"target":"Table","method":"newDeal"}}]},{"id":"e_kpwdug4","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(8,46,30,0.9)","pausesGame":true},{"id":"sc_kc8y6qn","name":"Results","kind":"overlay","elements":[{"id":"e_u3anald","type":"text","text":"{resultTitle}","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_hlruyf5","type":"text","text":"{resultStars}","anchor":"center","size":"huge","color":"#F6C453","showWhen":{"name":"won","op":"eq","value":true}},{"id":"e_8bair8l","type":"text","text":"{resultLine1}","anchor":"center","size":"big","color":"#F6C453"},{"id":"e_uxqg52f","type":"text","text":"{resultLine2}","anchor":"center","size":"small","color":"#D6F0E2"},{"id":"e_nu6quuj","type":"spacer","anchor":"center"},{"id":"e_zc3717o","type":"button","text":"Next deal ▶","anchor":"center","size":"big","showWhen":{"name":"won","op":"eq","value":true},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_q6plg0f","type":"button","text":"Try again","anchor":"center","size":"big","showWhen":{"name":"won","op":"eq","value":false},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_kwg1o26","type":"button","text":"New deal","anchor":"center","style":"ghost","showWhen":{"name":"won","op":"eq","value":false},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"callScript","params":{"target":"Table","method":"newDeal"}}]},{"id":"e_h46d5s7","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(8,46,30,0.9)","pausesGame":false},{"id":"sc_3uf66i1","name":"Menu screen","kind":"hud","elements":[{"id":"e_5nk3zz8","type":"text","text":"PATIENCE","anchor":"top","size":"huge","color":"#FFFFFF"},{"id":"e_1nrq9sl","type":"text","text":"Klondike on the baize · every deal can be won","anchor":"top","color":"#F6C453"},{"id":"e_lsj4jto","type":"text","text":"How to play","anchor":"bottom","size":"small","color":"#F6C453"},{"id":"e_fsto8yv","type":"text","text":"Build columns down, red on black · kings fill gaps","anchor":"bottom","size":"small","color":"#D6F0E2"},{"id":"e_madloog","type":"text","text":"Drag cards, or tap one to send it home · tap the stock to draw","anchor":"bottom","size":"small","color":"#D6F0E2"},{"id":"e_t36jpdy","type":"button","text":"Draw 1 · relaxed","anchor":"bottom","size":"big","actions":[{"type":"setVar","params":{"name":"drawMode","value":1}},{"type":"save","params":{}},{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_iy1a56t","type":"button","text":"Draw 3 · classic","anchor":"bottom","size":"big","actions":[{"type":"setVar","params":{"name":"drawMode","value":3}},{"type":"save","params":{}},{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_fdpiqlf","type":"text","text":"Wins {wins1} / {wins3} · best {bestScore1} / {bestScore3}","anchor":"bottom","size":"small","color":"#F6C453"}],"pausesGame":false}],"variables":[{"name":"drawMode","type":"number","value":1,"saved":true},{"name":"deal1","type":"number","value":0,"saved":true},{"name":"deal3","type":"number","value":0,"saved":true},{"name":"wins1","type":"number","value":0,"saved":true},{"name":"wins3","type":"number","value":0,"saved":true},{"name":"bestScore1","type":"number","value":0,"saved":true},{"name":"bestScore3","type":"number","value":0,"saved":true},{"name":"saveTick","type":"number","value":0,"saved":false},{"name":"score","type":"number","value":0,"saved":false},{"name":"moves","type":"number","value":0,"saved":false},{"name":"clock","type":"string","value":"0:00","saved":false},{"name":"cardsHome","type":"number","value":0,"saved":false},{"name":"dealLabel","type":"string","value":"","saved":false},{"name":"won","type":"boolean","value":false,"saved":false},{"name":"resultTitle","type":"string","value":"","saved":false},{"name":"resultStars","type":"string","value":"","saved":false},{"name":"resultLine1","type":"string","value":"","saved":false},{"name":"resultLine2","type":"string","value":"","saved":false}],"assets":[],"scripts":[{"id":"scr_58ix6y6","name":"Patience","from":"developer","lang":"js","source":"// Patience (Klondike). Drag cards or runs between piles, or tap a card to send it to the best place.\n// Tap the stock to draw (1 or 3 cards); an empty stock turns the waste over. HUD buttons call\n// me.undo(), me.hint() and me.newDeal().\nconst DEALS = {\"1\":[918605,871091,7920,348437,467222,625602,712711,791901,839415,47515,79191,744387,958200,989876,997795,617683,253409,15839,190057,649359,1076985,372194,395951,506817,807739,831496,110867,316761,1092823,1172013,1187851,285085,166300,213814,720630,1069066,586007,142543,538493,657278,1053228,261328,380113,522655,673116,847334,1084904,823577,546412,768144,87110,1045309,1179932,63353,1021552,1164094,443465,332599,95029,942362],\"3\":[3769447,1029473,633523,4497995,3500201,1892644,1512532,3642743,4466319,95031,4070369,150464,1124501,1734264,4395048,1338314,2589516,2035186,2082700,3793204,1773859,2256918,3318064,332601,427629,593928,1797616,3777366,665199,1955996,79193,1053230,1116582,2597435,3690257,2367784,2906276,4141640,1417504,2930033,4094126,4260425,4434643,1148258,2945871,1354152,950283,1156177,3650662,285087,776065,3991179,681037,831498,1164096,4323777,1480856,1647155,799822,2043105]};\nconst CARD = {\"w\":1,\"h\":1.4}, LAY = {\"dx\":1.08,\"topY\":4.75,\"tabY\":2.9,\"minY\":-5.7,\"fanDown\":0.22,\"fanMin\":0.3,\"fanMax\":0.5,\"wasteFan\":0.27,\"floorY\":-7.3}, PAR = {\"1\":300,\"3\":420}, FEED = {\"secs\":240,\"deals\":12};\nconst RANKS = [\"A\", \"2\", \"3\", \"4\", \"5\", \"6\", \"7\", \"8\", \"9\", \"10\", \"J\", \"Q\", \"K\"];\nconst SUITS = [\"♠\", \"♥\", \"♦\", \"♣\"];\nconst RED = \"#D42F45\", BLACK = \"#1D2433\";\nfunction makeRng(seed) {\n  let s = (Number(seed) || Math.floor(Math.random() * 2147483647)) >>> 0;\n  return function () {\n    s = (s + 0x6D2B79F5) >>> 0;\n    let t = s;\n    t = Math.imul(t ^ (t >>> 15), t | 1);\n    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);\n    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;\n  };\n}\n\nfunction cSuit(c) { return Math.floor(c / 13); }\nfunction cRank(c) { return (c % 13) + 1; }\nfunction cRed(c) { const s = cSuit(c); return s === 1 || s === 2; }\nfunction pDeal(seed, draw) {\n  const rnd = makeRng(seed);\n  const deck = [];\n  for (let i = 0; i < 52; i++) deck.push(i);\n  for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }\n  const s = { draw: draw === 3 ? 3 : 1, stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: [], score: 0, moves: 0, recycles: 0, idle: 0 };\n  for (let i = 0; i < 52; i++) s.up.push(false);\n  let k = 0;\n  for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) s.tab[c].push(deck[k++]);\n  for (let c = 0; c < 7; c++) s.up[s.tab[c][s.tab[c].length - 1]] = true;\n  while (k < 52) s.stock.push(deck[k++]);\n  return s;\n}\nfunction pPile(s, p) {\n  if (p === \"s\") return s.stock;\n  if (p === \"w\") return s.waste;\n  if (p[0] === \"f\") return s.found[Number(p[1])];\n  return s.tab[Number(p[1])];\n}\nfunction pFits(s, cards, to) {\n  const c = cards[0], pile = pPile(s, to);\n  if (to[0] === \"f\") return cards.length === 1 && cSuit(c) === Number(to[1]) && cRank(c) === pile.length + 1;\n  if (to[0] === \"t\") {\n    if (!pile.length) return cRank(c) === 13;\n    const top = pile[pile.length - 1];\n    return s.up[top] && cRed(top) !== cRed(c) && cRank(top) === cRank(c) + 1;\n  }\n  return false;\n}\nfunction pRun(s, from, idx) {\n  if (from === \"s\") return null;\n  const pile = pPile(s, from);\n  if (idx < 0 || idx >= pile.length) return null;\n  if ((from === \"w\" || from[0] === \"f\") && idx !== pile.length - 1) return null;\n  for (let i = idx; i < pile.length; i++) {\n    if (!s.up[pile[i]]) return null;\n    if (i > idx) { const a = pile[i - 1], b = pile[i]; if (cRed(a) === cRed(b) || cRank(a) !== cRank(b) + 1) return null; }\n  }\n  return pile.slice(idx);\n}\nfunction pMove(s, from, idx, to) {\n  if (from === to) return null;\n  const run = pRun(s, from, idx);\n  if (!run || !pFits(s, run, to)) return null;\n  const src = pPile(s, from), dst = pPile(s, to);\n  src.splice(idx);\n  for (const c of run) dst.push(c);\n  let pts = 0, flipped = -1;\n  if (to[0] === \"f\") pts += 10;\n  if (from === \"w\" && to[0] === \"t\") pts += 5;\n  if (from[0] === \"f\") pts -= 15;\n  if (from[0] === \"t\" && src.length && !s.up[src[src.length - 1]]) { flipped = src[src.length - 1]; s.up[flipped] = true; pts += 5; }\n  s.score = Math.max(0, s.score + pts);\n  s.moves++;\n  s.idle = 0;\n  return { run, flipped, pts, from, to };\n}\nfunction pDraw(s) {\n  if (!s.stock.length) {\n    if (!s.waste.length) return null;\n    while (s.waste.length) { const c = s.waste.pop(); s.up[c] = false; s.stock.push(c); }\n    s.recycles++;\n    if (s.draw === 1) s.score = Math.max(0, s.score - 20);\n    s.moves++;\n    s.idle++;\n    return { recycled: true, cards: [] };\n  }\n  const n = Math.min(s.draw, s.stock.length), cards = [];\n  for (let i = 0; i < n; i++) { const c = s.stock.pop(); s.up[c] = true; s.waste.push(c); cards.push(c); }\n  s.moves++;\n  s.idle++;\n  return { recycled: false, cards };\n}\nfunction pWon(s) { return s.found.every((f) => f.length === 13); }\nfunction pCanFinish(s) { return !s.stock.length && !s.waste.length && s.tab.every((col) => col.every((c) => s.up[c])) && !pWon(s); }\n/** Where a tapped card (and the cards on it) should go: a foundation first, then a column. */\nfunction pTapTarget(s, from, idx) {\n  const run = pRun(s, from, idx);\n  if (!run) return null;\n  if (run.length === 1 && from[0] !== \"f\") { const f = \"f\" + cSuit(run[0]); if (pFits(s, run, f)) return f; }\n  let empty = null;\n  for (let i = 0; i < 7; i++) {\n    const t = \"t\" + i;\n    if (t === from || !pFits(s, run, t)) continue;\n    if (s.tab[i].length) return t;\n    if (empty === null && !(from[0] === \"t\" && idx === 0)) empty = t;\n  }\n  return empty;\n}\n/** Useful moves, best first: [{ from, idx, to, why }]. Pointless shuffles (a king from one empty spot to\n * another, a run onto an equal spot that turns nothing over) are left out. */\nfunction pMoves(s) {\n  const out = [];\n  const tops = [];\n  if (s.waste.length) tops.push([\"w\", s.waste.length - 1]);\n  for (let i = 0; i < 7; i++) if (s.tab[i].length) tops.push([\"t\" + i, s.tab[i].length - 1]);\n  for (const [from, idx] of tops) {\n    const c = pPile(s, from)[idx], f = \"f\" + cSuit(c);\n    if (pFits(s, [c], f)) out.push({ from, idx, to: f, why: from === \"w\" ? 2 : 1 });\n  }\n  const kingWaiting = (s.waste.length && cRank(s.waste[s.waste.length - 1]) === 13) || s.tab.some((col) => { for (let j = 1; j < col.length; j++) if (s.up[col[j]] && !s.up[col[j - 1]] && cRank(col[j]) === 13) return true; return false; });\n  for (let i = 0; i < 7; i++) {\n    const col = s.tab[i];\n    for (let j = 0; j < col.length; j++) {\n      if (!s.up[col[j]]) continue;\n      const run = pRun(s, \"t\" + i, j);\n      if (!run) continue;\n      const reveals = j > 0 && !s.up[col[j - 1]];\n      const empties = j === 0;\n      for (let k = 0; k < 7; k++) {\n        if (k === i || !pFits(s, run, \"t\" + k)) continue;\n        const toEmpty = !s.tab[k].length;\n        if (reveals) out.push({ from: \"t\" + i, idx: j, to: \"t\" + k, why: 0, depth: j });\n        else if (empties && !toEmpty && kingWaiting) out.push({ from: \"t\" + i, idx: j, to: \"t\" + k, why: 4 });\n        else if (!reveals && !empties && !toEmpty && j > 0) {\n          // Moving part of a face-up run opens a card that could go to a foundation.\n          const under = col[j - 1];\n          if (pFits(s, [under], \"f\" + cSuit(under))) out.push({ from: \"t\" + i, idx: j, to: \"t\" + k, why: 3 });\n        }\n      }\n    }\n  }\n  if (s.waste.length) {\n    const w = s.waste.length - 1;\n    for (let k = 0; k < 7; k++) if (pFits(s, [s.waste[w]], \"t\" + k)) { out.push({ from: \"w\", idx: w, to: \"t\" + k, why: s.tab[k].length ? 5 : 6 }); break; }\n  }\n  out.sort((a, b) => a.why - b.why || (b.depth || 0) - (a.depth || 0));\n  return out;\n}\n/** The cards that can come up on the waste by drawing alone (draw 3 skips some until a later pass). */\nfunction pReachable(s) {\n  if (s.draw === 1) return s.stock.concat(s.waste);\n  const stock = s.stock.slice(), waste = s.waste.slice(), seen = [];\n  if (waste.length) seen.push(waste[waste.length - 1]);\n  const n = stock.length + waste.length, limit = 2 * (Math.ceil(n / 3) + 2);\n  for (let i = 0; i < limit; i++) {\n    if (!stock.length) { while (waste.length) stock.push(waste.pop()); continue; }\n    for (let k = 0; k < 3 && stock.length; k++) waste.push(stock.pop());\n    const top = waste[waste.length - 1];\n    if (seen.indexOf(top) < 0) seen.push(top);\n  }\n  return seen;\n}\n/** Can a card waiting in the stock or the waste be played where things stand? */\nfunction pStockHelps(s) {\n  for (const c of pReachable(s)) {\n    if (pFits(s, [c], \"f\" + cSuit(c))) return true;\n    for (let k = 0; k < 7; k++) if (pFits(s, [c], \"t\" + k)) return true;\n  }\n  return false;\n}\n/** A steady player's next step: a move, \"draw\", or null when nothing is left to try. */\nfunction pBot(s) {\n  const m = pMoves(s);\n  if (m.length) return m[0];\n  if (!pStockHelps(s)) return null;\n  if (s.idle > 2 * (Math.ceil((s.stock.length + s.waste.length) / s.draw) + 2)) return null;\n  return \"draw\";\n}\n/** Nothing useful can happen: no move on the table and no card in the stock fits anywhere. */\nfunction pStuck(s) { return !pWon(s) && !pMoves(s).length && !pStockHelps(s); }\n\nfunction colX(i) { return (i - 3) * LAY.dx; }\nfunction slotPos(p) {\n  if (p === \"s\") return [colX(0), LAY.topY];\n  if (p === \"w\") return [colX(1), LAY.topY];\n  if (p[0] === \"f\") return [colX(3 + Number(p[1])), LAY.topY];\n  return [colX(Number(p[1])), LAY.tabY];\n}\nfunction fanOf(s, i) {\n  const col = s.tab[i];\n  let downs = 0;\n  for (const c of col) if (!s.up[c]) downs++;\n  const ups = col.length - downs;\n  if (ups <= 1) return LAY.fanMax;\n  return Math.max(LAY.fanMin, Math.min(LAY.fanMax, (LAY.tabY - LAY.minY - downs * LAY.fanDown) / (ups - 1)));\n}\n/** Where every card belongs now: card -> [x, y, z]. */\nfunction targets(st) {\n  const s = st.s, out = [];\n  s.stock.forEach((c, j) => { out[c] = [colX(0) - Math.floor(j / 8) * 0.02, LAY.topY + Math.floor(j / 8) * 0.02, 0.2 + j * 0.05]; });\n  const wl = s.waste.length;\n  s.waste.forEach((c, j) => { const k = s.draw === 3 ? Math.max(0, j - Math.max(0, wl - 3)) : 0; out[c] = [colX(1) + k * LAY.wasteFan, LAY.topY, 0.2 + j * 0.05]; });\n  s.found.forEach((f, i) => f.forEach((c, j) => { out[c] = [colX(3 + i), LAY.topY, 0.2 + j * 0.05]; }));\n  s.tab.forEach((col, i) => {\n    const fan = fanOf(s, i);\n    let y = LAY.tabY;\n    col.forEach((c, j) => { out[c] = [colX(i), y, 0.2 + j * 0.05]; y -= s.up[c] ? fan : LAY.fanDown; });\n  });\n  return out;\n}\n/** Where the next card dropped on a pile would sit. */\nfunction nextPos(st, p) {\n  if (p[0] === \"t\") {\n    const i = Number(p[1]), col = st.s.tab[i];\n    if (!col.length) return slotPos(p);\n    const t = st.tgt[col[col.length - 1]];\n    return [t[0], t[1] - fanOf(st.s, i)];\n  }\n  return slotPos(p);\n}\nfunction kid(game, root, part) {\n  if (!root) return null;\n  const n = root.name.slice(root.name.lastIndexOf(\" \") + 1);\n  return game.find(\"Card \" + part + \" \" + n);\n}\nfunction paintCard(game, card, c) {\n  const red = cRed(c), r = cRank(c), col = red ? RED : BLACK;\n  if (card.rank) { card.rank.setText(RANKS[r - 1]); card.rank.setColor(col); }\n  if (card.suit) { card.suit.setText(SUITS[cSuit(c)]); card.suit.setColor(col); }\n  if (card.pip) { card.pip.setText(r > 10 ? RANKS[r - 1] : SUITS[cSuit(c)]); card.pip.setColor(r > 10 ? (red ? \"#A3122A\" : \"#14213D\") : col); }\n  if (card.court) { if (r > 10) { card.court.show(); card.court.setColor(red ? \"#FFD8DC\" : \"#D9E4FF\"); } else card.court.hide(); }\n}\nfunction spawnCards(st, game) {\n  st.cards = [];\n  for (let c = 0; c < 52; c++) {\n    const a = game.spawn(\"Card\", [colX(0), LAY.topY, 0.2]);\n    const card = { a, rank: kid(game, a, \"rank\"), suit: kid(game, a, \"suit\"), pip: kid(game, a, \"pip\"), court: kid(game, a, \"court\"), back: kid(game, a, \"back\"), up: null, at: \"\" };\n    paintCard(game, card, c);\n    st.cards.push(card);\n  }\n}\nfunction setFace(st, game, c, up, animate) {\n  const card = st.cards[c];\n  if (card.up === up) return;\n  card.up = up;\n  if (card.back) { if (up) card.back.hide(); else card.back.show(); }\n  if (animate && up && card.a) { card.a.setScale(0.05, 1, 1); game.tween(card.a, { scale: [1, 1, 1] }, 0.14, { ease: \"out\" }); }\n}\n/** Moves every card to where it belongs (tweened), turning faces as needed. */\nfunction layout(st, game, speed) {\n  st.tgt = targets(st);\n  const dragged = st.drag && st.drag.moved ? st.drag.run : [];\n  for (let c = 0; c < 52; c++) {\n    const card = st.cards[c], t = st.tgt[c];\n    if (!t) continue;\n    setFace(st, game, c, !!st.s.up[c], speed !== 0);\n    if (dragged.indexOf(c) >= 0 || !card.a) continue;\n    const key = t[0].toFixed(3) + \",\" + t[1].toFixed(3) + \",\" + t[2].toFixed(3);\n    if (key === card.at) continue;\n    card.at = key;\n    if (!speed) { card.a.setPosition(t[0], t[1], t[2]); continue; }\n    const p = card.a.position;\n    card.a.setPosition(p[0], p[1], Math.max(p[2], 3 + t[2]));\n    // The scale too: one tween per card, so this one replaces the turning one (setFace) and has to finish it.\n    game.tween(card.a, { position: [t[0], t[1], 3 + t[2]], scale: [1, 1, 1] }, speed, { ease: \"out\", then: () => { if (card.at === key) card.a.setPosition(t[0], t[1], t[2]); } });\n  }\n  const slot = game.find(\"Stock again\");\n  if (slot) { if (!st.s.stock.length && st.s.waste.length) slot.show(); else slot.hide(); }\n}\nfunction clock(t) { const s = Math.floor(t); return Math.floor(s / 60) + \":\" + String(s % 60).padStart(2, \"0\"); }\nfunction showVars(st, game) {\n  game.set(\"score\", st.s.score);\n  game.set(\"moves\", st.s.moves);\n  game.set(\"cardsHome\", st.s.found.reduce((n, f) => n + f.length, 0));\n}\n\n/** The card (and pile) under a point: the top-most face-up card, a face-down one, or the stock. */\nfunction pickCard(st, w) {\n  const s = st.s;\n  let best = null, bz = -1;\n  const consider = (from, idx, c) => {\n    const t = st.tgt[c];\n    if (!t || Math.abs(w[0] - t[0]) > CARD.w / 2 + 0.04 || Math.abs(w[1] - t[1]) > CARD.h / 2 + 0.04) return;\n    if (t[2] > bz) { bz = t[2]; best = { from, idx, c }; }\n  };\n  if (s.waste.length) consider(\"w\", s.waste.length - 1, s.waste[s.waste.length - 1]);\n  s.found.forEach((f, i) => { if (f.length) consider(\"f\" + i, f.length - 1, f[f.length - 1]); });\n  s.tab.forEach((col, i) => col.forEach((c, j) => consider(\"t\" + i, j, c)));\n  if (best) return best;\n  const sp = slotPos(\"s\");\n  if (Math.abs(w[0] - sp[0]) <= CARD.w / 2 + 0.06 && Math.abs(w[1] - sp[1]) <= CARD.h / 2 + 0.06) return { from: \"s\", idx: -1, c: -1 };\n  return null;\n}\n\nfunction remember(st) { st.history.push(JSON.stringify(st.s)); if (st.history.length > 400) st.history.shift(); }\n\nfunction startClock(st) { if (!st.running && !st.view) st.running = true; }\n\nfunction drawStock(st, game) {\n  if (st.over || st.auto) return;\n  remember(st);\n  const r = pDraw(st.s);\n  if (!r) { st.history.pop(); if (!st.view) { game.sound(\"fail\", 0.3); game.popText(\"Stock is empty\", [colX(0), LAY.topY - 1, 6], { color: \"#FFFFFF\", size: 0.4 }); } return; }\n  startClock(st);\n  if (r.recycled) { game.sound(\"whoosh\", 0.5); if (!st.view && st.s.draw === 1) game.popText(\"-20\", [colX(0), LAY.topY - 0.9, 6], { color: \"#FFB3B3\", size: 0.45 }); }\n  else game.sound(\"click\", 0.45);\n  layout(st, game, 0.16);\n  afterMove(st, game);\n}\n\nfunction doMove(st, game, from, idx, to) {\n  if (st.over) return false;\n  remember(st);\n  const r = pMove(st.s, from, idx, to);\n  if (!r) { st.history.pop(); return false; }\n  startClock(st);\n  layout(st, game, 0.16);\n  const d = st.tgt[r.run[0]];\n  if (!st.view) {\n    if (to[0] === \"f\") {\n      const rank = cRank(r.run[0]);\n      game.note([\"C5\", \"D5\", \"E5\", \"F5\", \"G5\", \"A5\", \"B5\", \"C6\", \"D6\", \"E6\", \"F6\", \"G6\", \"A6\"][rank - 1], 0.18, { wave: \"triangle\", volume: 0.35 });\n      game.burst([d[0], d[1], 6], { color: \"#FFD166\", color2: \"#FFFFFF\", count: rank === 13 ? 40 : 14, speed: rank === 13 ? 4 : 2.2, shape: \"star\" });\n      if (rank === 13) { game.popText(SUITS[cSuit(r.run[0])] + \" done!\", [d[0], d[1] - 1.1, 6], { color: \"#FFE08A\", size: 0.5 }); game.sound(\"combo\", 0.6); }\n      else if (r.pts > 0) game.popText(\"+\" + r.pts, [d[0], d[1] - 0.9, 6], { color: \"#FFFFFF\", size: 0.4 });\n    } else {\n      game.sound(\"place\", 0.5);\n      if (r.pts > 0) game.popText(\"+\" + r.pts, [d[0], d[1] + 0.5, 6], { color: \"#FFFFFF\", size: 0.4 });\n    }\n    if (r.flipped >= 0) game.wait(0.12, () => game.sound(\"pop\", 0.35));\n    game.vibrate(6);\n  } else game.sound(\"click\", 0.15);\n  afterMove(st, game);\n  return true;\n}\n\nfunction afterMove(st, game) {\n  showVars(st, game);\n  if (pWon(st.s)) { win(st, game); return; }\n  if (pCanFinish(st.s) && !st.auto) {\n    st.auto = true; st.autoT = 0;\n    if (!st.view) { game.popText(\"Finishing…\", [0, 0, 6], { color: \"#FFE08A\", size: 0.6 }); game.sound(\"whoosh\", 0.5); }\n    return;\n  }\n  if (!st.view && pStuck(st.s)) { st.stuckAt = st.t; game.wait(0.7, () => { if (st.stuckAt >= 0 && pStuck(st.s)) lose(st, game); }); }\n}\n\nfunction tapCard(st, game, hit) {\n  if (hit.from === \"s\") { drawStock(st, game); return; }\n  const to = pTapTarget(st.s, hit.from, hit.idx);\n  if (to && doMove(st, game, hit.from, hit.idx, to)) return;\n  const card = st.cards[hit.c];\n  if (card && card.a) card.a.flash(\"#FFB3B3\", 0.12);\n  game.sound(\"fail\", 0.25);\n}\n\nfunction press(st, game, w) {\n  if (st.view) return;\n  if (st.over) { if (st.cascade && !st.cascade.shown) showResults(st, game); return; }\n  if (st.auto || !w) return;\n  const hit = pickCard(st, w);\n  if (!hit) return;\n  if (hit.from === \"s\") { st.drag = { stock: true }; return; }\n  const run = pRun(st.s, hit.from, hit.idx);\n  if (!run) { const card = st.cards[hit.c]; if (card && card.a) card.a.flash(\"#FFFFFF\", 0.1); return; }\n  const b = st.tgt[run[0]];\n  st.drag = { from: hit.from, idx: hit.idx, c: hit.c, run, sx: w[0], sy: w[1], bx: b[0], by: b[1], moved: false, x: b[0], y: b[1] };\n}\nfunction dragTo(st, game, w) {\n  const d = st.drag;\n  if (!d || d.stock || !w) return;\n  const dx = w[0] - d.sx, dy = w[1] - d.sy;\n  if (!d.moved && Math.hypot(dx, dy) < 0.15) return;\n  if (!d.moved) { d.moved = true; game.sound(\"click\", 0.25); }\n  d.x = d.bx + dx; d.y = d.by + dy;\n  d.run.forEach((c, k) => { const a = st.cards[c].a; if (a) a.setPosition(d.x, d.y - k * 0.42, 4 + k * 0.05); st.cards[c].at = \"\"; });\n}\nfunction release(st, game, w) {\n  const d = st.drag;\n  st.drag = null;\n  if (!d) return;\n  if (d.stock) { const hit = w ? pickCard(st, w) : null; if (hit && hit.from === \"s\") drawStock(st, game); return; }\n  if (!d.moved) { tapCard(st, game, { from: d.from, idx: d.idx, c: d.c }); return; }\n  // Dropped: the nearest pile within reach that takes the run.\n  let best = null, bd = 1.25;\n  for (const p of [\"f0\", \"f1\", \"f2\", \"f3\", \"t0\", \"t1\", \"t2\", \"t3\", \"t4\", \"t5\", \"t6\"]) {\n    if (p === d.from || !pFits(st.s, d.run, p)) continue;\n    const n = nextPos(st, p), dd = Math.hypot((n[0] - d.x) * 1.2, n[1] - d.y);\n    if (dd < bd) { bd = dd; best = p; }\n  }\n  if (best && doMove(st, game, d.from, d.idx, best)) return;\n  game.sound(\"pop\", 0.3);\n  layout(st, game, 0.18);\n}\n/** A touch taken away (in a game feed: a vertical swipe to the next game): no tap, no drop. */\nfunction letGo(st, game) {\n  const d = st.drag;\n  st.drag = null;\n  if (d && d.moved) layout(st, game, 0.18);\n}\n\nfunction undo(st, game) {\n  if (st.over || st.auto || st.view) return;\n  if (!st.history.length) { game.popText(\"Nothing to undo\", [0, LAY.minY, 6], { color: \"#FFFFFF\", size: 0.42 }); game.sound(\"fail\", 0.3); return; }\n  st.s = JSON.parse(st.history.pop());\n  st.undos++; st.stuckAt = -1;\n  game.sound(\"whoosh\", 0.4);\n  layout(st, game, 0.16);\n  showVars(st, game);\n}\nfunction hint(st, game) {\n  if (st.over || st.auto || st.view) return;\n  st.hints++;\n  const m = pMoves(st.s)[0];\n  if (m) {\n    const run = pRun(st.s, m.from, m.idx), n = nextPos(st, m.to);\n    run.forEach((c) => { const a = st.cards[c].a; if (a) a.flash(\"#FFE08A\", 0.35); });\n    const dest = pPile(st.s, m.to);\n    if (dest.length) { const a = st.cards[dest[dest.length - 1]].a; if (a) game.wait(0.3, () => a.flash(\"#9BF6B0\", 0.35)); }\n    game.burst([n[0], n[1], 6], { color: \"#9BF6B0\", color2: \"#FFFFFF\", count: 12, speed: 1.6 });\n    game.sound(\"select\", 0.4);\n    return m;\n  }\n  if (pStockHelps(st.s)) {\n    const sp = slotPos(\"s\");\n    game.popText(st.s.stock.length ? \"Draw a card\" : \"Turn the stock over\", [sp[0] + 1.2, sp[1] - 1.1, 6], { color: \"#FFE08A\", size: 0.42 });\n    const top = st.s.stock[st.s.stock.length - 1];\n    if (top !== undefined && st.cards[top].a) st.cards[top].a.flash(\"#FFE08A\", 0.35);\n    game.sound(\"select\", 0.4);\n    return \"draw\";\n  }\n  game.popText(\"No moves left · try Undo\", [0, 0, 6], { color: \"#FFB3B3\", size: 0.45 });\n  game.sound(\"fail\", 0.4);\n  return null;\n}\n\nfunction dealKey(st) { return \"deal\" + st.s.draw; }\nfunction nextDeal(st, game) {\n  const k = dealKey(st), list = DEALS[st.s.draw];\n  game.set(k, (Math.floor(Number(game.get(k) || 0)) + 1) % list.length);\n  game.add(\"saveTick\", 1);\n}\n\nfunction win(st, game) {\n  if (st.over) return;\n  st.over = true; st.auto = false; st.running = false;\n  if (st.view) { startCascade(st, game); return; }\n  const secs = Math.max(1, Math.round(st.t)), draw = st.s.draw, par = PAR[draw];\n  const bonus = Math.max(0, Math.round((par * 2 - secs) * 2));\n  const total = st.s.score + bonus;\n  const fast = secs <= par, clean = st.undos === 0 && st.hints === 0;\n  const stars = 1 + (fast ? 1 : 0) + (clean ? 1 : 0);\n  const bestKey = \"bestScore\" + draw, best = Number(game.get(bestKey) || 0);\n  const isBest = total > best;\n  if (isBest) game.set(bestKey, total);\n  game.add(\"wins\" + draw, 1);\n  nextDeal(st, game);\n  game.set(\"score\", total);\n  game.set(\"won\", true);\n  game.set(\"resultTitle\", stars === 3 ? \"Flawless!\" : \"You won!\");\n  game.set(\"resultStars\", [\"☆☆☆\", \"★☆☆\", \"★★☆\", \"★★★\"][stars]);\n  game.set(\"resultLine1\", \"Score \" + total + (isBest ? \"  · new best!\" : \"  · best \" + Math.max(best, total)));\n  game.set(\"resultLine2\", clock(secs) + \" (\" + (fast ? \"under \" + clock(par) + \" ✓\" : \"par \" + clock(par) + \" ✗\") + \")  ·  \" + st.s.moves + \" moves  ·  \" + (clean ? \"no undo or hints ✓\" : \"undo/hints used ✗\") + \"  ·  time bonus \" + bonus);\n  game.sound(\"clear\", 0.9);\n  game.wait(0.4, () => game.sound(\"cheer\", 0.6));\n  game.flash(\"#FFFFFF\", 0.2);\n  startCascade(st, game);\n}\nfunction lose(st, game) {\n  if (st.over) return;\n  st.over = true; st.running = false;\n  const home = st.s.found.reduce((n, f) => n + f.length, 0);\n  game.set(\"won\", false);\n  game.set(\"resultTitle\", \"No moves left\");\n  game.set(\"resultStars\", \"\");\n  game.set(\"resultLine1\", home + \" of 52 cards home\");\n  game.set(\"resultLine2\", \"Every deal here can be won: try it again, and turn face-down cards over early\");\n  game.sound(\"over\", 0.7);\n  game.shake(0.12, 0.3);\n  game.wait(1.0, () => game.showScreen(\"Results\"));\n}\n/** A feed run's clock ran out: the run ends with the score so far (the Results screen is the feed's end). */\nfunction timeUp(st, game) {\n  if (st.over) return;\n  st.over = true; st.running = false; st.auto = false;\n  letGo(st, game);\n  const home = st.s.found.reduce((n, f) => n + f.length, 0);\n  game.set(\"clock\", \"0:00\");\n  game.set(\"won\", false);\n  game.set(\"resultTitle\", \"Time's up\");\n  game.set(\"resultStars\", \"\");\n  game.set(\"resultLine1\", \"Score \" + st.s.score + \"  ·  \" + home + \" of 52 cards home\");\n  game.set(\"resultLine2\", \"Turn face-down cards over early and send cards home as soon as they fit\");\n  game.sound(\"over\", 0.7);\n  game.wait(0.8, () => game.showScreen(\"Results\"));\n}\nfunction showResults(st, game) {\n  if (!st.cascade || st.cascade.shown) return;\n  st.cascade.shown = true;\n  if (!st.view) game.showScreen(\"Results\");\n}\n/** The win: cards leap off the foundations one by one and bounce down the table. */\nfunction startCascade(st, game) {\n  const order = [];\n  for (let r = 12; r >= 0; r--) for (let i = 0; i < 4; i++) { const c = st.s.found[i][r]; if (c !== undefined) order.push(c); }\n  st.cascade = { order, next: 0, t: 0, flying: [], shown: false, end: -1 };\n}\nfunction stepCascade(st, game, dt) {\n  const k = st.cascade;\n  k.t += dt;\n  while (k.next < k.order.length && k.t >= k.next * 0.09) {\n    const c = k.order[k.next++], card = st.cards[c];\n    if (!card.a) continue;\n    const p = card.a.position;\n    card.at = \"\";\n    k.flying.push({ c, x: p[0], y: p[1], z: 6 + k.next * 0.02, vx: (st.rnd() < 0.5 ? -1 : 1) * (1.4 + st.rnd() * 2.6), vy: 1 + st.rnd() * 4 });\n    if (!st.view && k.next % 4 === 1) game.note([\"C5\", \"E5\", \"G5\", \"C6\"][Math.floor(k.next / 4) % 4], 0.12, { wave: \"triangle\", volume: 0.15 });\n  }\n  for (const f of k.flying) {\n    if (f.done) continue;\n    f.vy -= 20 * dt; f.x += f.vx * dt; f.y += f.vy * dt;\n    if (f.y < LAY.floorY) { f.y = LAY.floorY; f.vy = Math.abs(f.vy) * 0.72; }\n    if (Math.abs(f.x) > 5) f.done = true;\n    const a = st.cards[f.c].a;\n    if (a) a.setPosition(f.x, f.y, f.z);\n  }\n  if (k.next >= k.order.length && k.flying.every((f) => f.done)) {\n    if (k.end < 0) k.end = k.t;\n    if (k.t - k.end > (st.view ? 1.5 : 0.4)) {\n      if (st.view) newShowcaseDeal(st, game); else showResults(st, game);\n    }\n  } else if (k.t > 12) showResults(st, game);\n}\n\nfunction deal(st, game, seed, draw) {\n  st.s = pDeal(seed, draw);\n  st.history = []; st.undos = 0; st.hints = 0; st.t = 0; st.running = false; st.over = false; st.auto = false; st.autoT = 0; st.cascade = null; st.stuckAt = -1; st.drag = null;\n  for (const card of st.cards) card.at = \"\";\n  // Deal animation: every card flies from the stock to its place, column by column.\n  st.tgt = targets(st);\n  const sp = slotPos(\"s\");\n  for (let c = 0; c < 52; c++) {\n    const card = st.cards[c];\n    card.up = null;\n    setFace(st, game, c, false, false);\n    if (card.a) card.a.setPosition(sp[0], sp[1], 0.2 + c * 0.01);\n  }\n  let k = 0;\n  st.s.tab.forEach((col) => col.forEach((c) => {\n    const card = st.cards[c], t = st.tgt[c], up = st.s.up[c];\n    card.at = t[0].toFixed(3) + \",\" + t[1].toFixed(3) + \",\" + t[2].toFixed(3);\n    const delay = 0.15 + k++ * 0.035;\n    game.wait(delay, () => {\n      if (card.a) game.tween(card.a, { position: [t[0], t[1], t[2]] }, 0.22, { ease: \"out\" });\n      if (!st.view && k % 3 === 0) game.sound(\"click\", 0.15);\n      if (up) game.wait(0.22, () => setFace(st, game, c, true, true));\n    });\n  }));\n  st.s.stock.forEach((c) => { const t = st.tgt[c]; st.cards[c].at = t[0].toFixed(3) + \",\" + t[1].toFixed(3) + \",\" + t[2].toFixed(3); if (st.cards[c].a) st.cards[c].a.setPosition(t[0], t[1], t[2]); });\n  st.dealtAt = 0.2 + k * 0.035 + 0.3;\n  showVars(st, game);\n}\nfunction newShowcaseDeal(st, game) {\n  const list = DEALS[1];\n  st.showIdx = (st.showIdx + 1) % list.length;\n  deal(st, game, list[st.showIdx], 1);\n}\n\nbehaviour(\"Patience\", {\n  settings: { seed: 0, draw: 0, view: 0 },\n  start(me, game) {\n    const st = this;\n    // In a game feed the preview card is the showcase (the steady player plays it); a run is one quick deal on the clock.\n    st.view = Number(st.view) === 1 || game.feed.mode === \"preview\";\n    st.feed = !st.view && game.feed.mode === \"play\";\n    st.rnd = makeRng(st.seed || 0);\n    st.t = 0; st.clock = -1;\n    spawnCards(st, game);\n    const draw = Number(st.draw) === 3 || (!Number(st.draw) && !st.feed && Number(game.get(\"drawMode\")) === 3) ? 3 : 1;\n    let seed;\n    if (st.view) { st.showIdx = Math.floor(st.rnd() * 10); seed = DEALS[1][st.showIdx]; }\n    else if (Number(st.seed)) seed = Number(st.seed);\n    else if (st.feed) seed = DEALS[draw][Math.floor(game.random(0, FEED.deals)) % FEED.deals];\n    else {\n      const list = DEALS[draw];\n      const idx = Math.max(0, Math.floor(Number(game.get(\"deal\" + draw) || 0))) % list.length;\n      seed = list[idx];\n    }\n    deal(st, game, seed, st.view ? 1 : draw);\n    if (!st.view) {\n      const idx = Math.max(0, Math.floor(Number(game.get(\"deal\" + draw) || 0))) % DEALS[draw].length;\n      game.set(\"dealLabel\", \"Deal \" + (idx + 1) + \" · Draw \" + draw);\n      game.set(\"won\", false);\n      game.set(\"clock\", \"0:00\");\n    }\n    // A feed run's clock counts down from the first second.\n    if (st.feed) { st.running = true; game.set(\"clock\", clock(FEED.secs)); }\n    me.undo = () => undo(st, game);\n    me.hint = () => hint(st, game);\n    me.newDeal = () => { if (!st.view) { nextDeal(st, game); game.restartScene(); } };\n    st.core = {\n      state: () => st.s,\n      setState: (s) => { st.s = s; layout(st, game, 0); afterMove(st, game); },\n      pos: (c) => st.tgt[c],\n      // A finger on a card's top strip (the part a fanned column shows).\n      tap: (from, idx) => { const pile = from === \"s\" ? null : pPile(st.s, from); const c = pile ? pile[idx] : -1; const w = c >= 0 ? st.tgt[c] : slotPos(\"s\"); press(st, game, [w[0], w[1] + 0.5, 0]); release(st, game, [w[0], w[1] + 0.5, 0]); },\n      drag: (from, idx, to) => {\n        const c = pPile(st.s, from)[idx], b = [st.tgt[c][0], st.tgt[c][1] + 0.5], n = nextPos(st, to);\n        press(st, game, [b[0], b[1], 0]);\n        dragTo(st, game, [b[0] + 0.3, b[1] - 0.3, 0]);\n        dragTo(st, game, [n[0], n[1], 0]);\n        release(st, game, [n[0], n[1], 0]);\n      },\n      botStep: () => {\n        const b = pBot(st.s);\n        if (!b) return null;\n        if (b === \"draw\") st.core.tap(\"s\", -1); else st.core.drag(b.from, b.idx, b.to);\n        return b;\n      },\n    };\n  },\n  update(me, game, dt) {\n    const st = this;\n    if (st.running) {\n      st.t += dt;\n      const shown = Math.floor(st.t);\n      if (shown !== st.clock) { st.clock = shown; game.set(\"clock\", st.feed ? clock(Math.max(0, FEED.secs - shown)) : clock(st.t)); }\n      if (st.feed && st.t >= FEED.secs && !st.over && !st.auto) timeUp(st, game);\n    }\n    if (st.cascade) { stepCascade(st, game, dt); return; }\n    if (st.auto && !st.over) {\n      st.autoT += dt;\n      if (st.autoT >= 0.09) {\n        st.autoT = 0;\n        let best = null;\n        st.s.tab.forEach((col, i) => { if (!col.length) return; const c = col[col.length - 1]; if (pFits(st.s, [c], \"f\" + cSuit(c)) && (!best || cRank(c) < cRank(best.c))) best = { from: \"t\" + i, idx: col.length - 1, c }; });\n        if (best) doMove(st, game, best.from, best.idx, \"f\" + cSuit(best.c));\n        else st.auto = false;\n      }\n      return;\n    }\n    if (st.view && !st.over && st.t >= 0) {\n      st.botT = (st.botT || 0) + dt;\n      st.showT = (st.showT || 0) + dt;\n      if (st.showT > st.dealtAt && st.botT > 0.45) {\n        st.botT = 0;\n        const b = pBot(st.s);\n        if (b === \"draw\") drawStock(st, game);\n        else if (b) doMove(st, game, b.from, b.idx, b.to);\n        else newShowcaseDeal(st, game);\n        if (st.over) st.showT = 0;\n      }\n    }\n  },\n  on: {\n    pointerDown(me, game, p) { press(this, game, p && p.world); },\n    pointerMove(me, game, p) { dragTo(this, game, p && p.world); },\n    pointerUp(me, game, p) { if (p && p.cancelled) letGo(this, game); else release(this, game, p && p.world); },\n  },\n});\n","settings":[{"key":"seed","label":"Deal this shuffle (0 = the next winnable deal)","value":0,"min":0,"max":9999999,"step":1},{"key":"draw","label":"Draw (0 = the menu choice, 1 or 3)","value":0,"min":0,"max":3,"step":1},{"key":"view","label":"Menu showcase (1) or play (0)","value":0,"min":0,"max":1,"step":1}],"createdAt":1796690911116,"updatedAt":1796690911116,"steps":["Deal a winnable shuffle: seven columns (one to seven cards, the top one face up), the rest in the stock.","Tap the stock to draw 1 or 3 cards onto the waste; an empty stock turns the waste back over.","Drag a face-up card (and the cards on it) onto a column one higher in the other colour, or onto its foundation; a king goes into an empty column. A tap sends it to the best place.","Turning a column's last face-down card scores; foundations score most. Undo and hints are always there.","With every card face up the game finishes itself; four full foundations win. Stars: win, beat the par time, no undo or hints."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"storybook","primary":"#C4314B","accent":"#F6C453","text":"#FFFFFF","panel":"rgba(8,46,30,0.92)","radius":16},"feed":{"play":{"scene":"Play","set":{"drawMode":1}},"preview":{"scene":"Play","set":{"drawMode":1},"autoplay":"none"},"results":{"screens":["Results"]},"score":"score","verticalInput":true,"length":"medium","moods":["chill","brainy"],"category":"quiz","palette":["#17714A","#0F5A39","#C4314B","#FFFDF7","#F6C453","#FFFFFF"]}},"createdAt":1796690911116,"updatedAt":1796690911116,"example":"patience"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{}};
window.__MMINER_SCRIPTS__ = {
"scr_58ix6y6": function (behaviour, libs) {"use strict";
// Patience (Klondike). Drag cards or runs between piles, or tap a card to send it to the best place.
// Tap the stock to draw (1 or 3 cards); an empty stock turns the waste over. HUD buttons call
// me.undo(), me.hint() and me.newDeal().
const DEALS = {"1":[918605,871091,7920,348437,467222,625602,712711,791901,839415,47515,79191,744387,958200,989876,997795,617683,253409,15839,190057,649359,1076985,372194,395951,506817,807739,831496,110867,316761,1092823,1172013,1187851,285085,166300,213814,720630,1069066,586007,142543,538493,657278,1053228,261328,380113,522655,673116,847334,1084904,823577,546412,768144,87110,1045309,1179932,63353,1021552,1164094,443465,332599,95029,942362],"3":[3769447,1029473,633523,4497995,3500201,1892644,1512532,3642743,4466319,95031,4070369,150464,1124501,1734264,4395048,1338314,2589516,2035186,2082700,3793204,1773859,2256918,3318064,332601,427629,593928,1797616,3777366,665199,1955996,79193,1053230,1116582,2597435,3690257,2367784,2906276,4141640,1417504,2930033,4094126,4260425,4434643,1148258,2945871,1354152,950283,1156177,3650662,285087,776065,3991179,681037,831498,1164096,4323777,1480856,1647155,799822,2043105]};
const CARD = {"w":1,"h":1.4}, LAY = {"dx":1.08,"topY":4.75,"tabY":2.9,"minY":-5.7,"fanDown":0.22,"fanMin":0.3,"fanMax":0.5,"wasteFan":0.27,"floorY":-7.3}, PAR = {"1":300,"3":420}, FEED = {"secs":240,"deals":12};
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♥", "♦", "♣"];
const RED = "#D42F45", BLACK = "#1D2433";
function makeRng(seed) {
  let s = (Number(seed) || Math.floor(Math.random() * 2147483647)) >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cSuit(c) { return Math.floor(c / 13); }
function cRank(c) { return (c % 13) + 1; }
function cRed(c) { const s = cSuit(c); return s === 1 || s === 2; }
function pDeal(seed, draw) {
  const rnd = makeRng(seed);
  const deck = [];
  for (let i = 0; i < 52; i++) deck.push(i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  const s = { draw: draw === 3 ? 3 : 1, stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: [], score: 0, moves: 0, recycles: 0, idle: 0 };
  for (let i = 0; i < 52; i++) s.up.push(false);
  let k = 0;
  for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) s.tab[c].push(deck[k++]);
  for (let c = 0; c < 7; c++) s.up[s.tab[c][s.tab[c].length - 1]] = true;
  while (k < 52) s.stock.push(deck[k++]);
  return s;
}
function pPile(s, p) {
  if (p === "s") return s.stock;
  if (p === "w") return s.waste;
  if (p[0] === "f") return s.found[Number(p[1])];
  return s.tab[Number(p[1])];
}
function pFits(s, cards, to) {
  const c = cards[0], pile = pPile(s, to);
  if (to[0] === "f") return cards.length === 1 && cSuit(c) === Number(to[1]) && cRank(c) === pile.length + 1;
  if (to[0] === "t") {
    if (!pile.length) return cRank(c) === 13;
    const top = pile[pile.length - 1];
    return s.up[top] && cRed(top) !== cRed(c) && cRank(top) === cRank(c) + 1;
  }
  return false;
}
function pRun(s, from, idx) {
  if (from === "s") return null;
  const pile = pPile(s, from);
  if (idx < 0 || idx >= pile.length) return null;
  if ((from === "w" || from[0] === "f") && idx !== pile.length - 1) return null;
  for (let i = idx; i < pile.length; i++) {
    if (!s.up[pile[i]]) return null;
    if (i > idx) { const a = pile[i - 1], b = pile[i]; if (cRed(a) === cRed(b) || cRank(a) !== cRank(b) + 1) return null; }
  }
  return pile.slice(idx);
}
function pMove(s, from, idx, to) {
  if (from === to) return null;
  const run = pRun(s, from, idx);
  if (!run || !pFits(s, run, to)) return null;
  const src = pPile(s, from), dst = pPile(s, to);
  src.splice(idx);
  for (const c of run) dst.push(c);
  let pts = 0, flipped = -1;
  if (to[0] === "f") pts += 10;
  if (from === "w" && to[0] === "t") pts += 5;
  if (from[0] === "f") pts -= 15;
  if (from[0] === "t" && src.length && !s.up[src[src.length - 1]]) { flipped = src[src.length - 1]; s.up[flipped] = true; pts += 5; }
  s.score = Math.max(0, s.score + pts);
  s.moves++;
  s.idle = 0;
  return { run, flipped, pts, from, to };
}
function pDraw(s) {
  if (!s.stock.length) {
    if (!s.waste.length) return null;
    while (s.waste.length) { const c = s.waste.pop(); s.up[c] = false; s.stock.push(c); }
    s.recycles++;
    if (s.draw === 1) s.score = Math.max(0, s.score - 20);
    s.moves++;
    s.idle++;
    return { recycled: true, cards: [] };
  }
  const n = Math.min(s.draw, s.stock.length), cards = [];
  for (let i = 0; i < n; i++) { const c = s.stock.pop(); s.up[c] = true; s.waste.push(c); cards.push(c); }
  s.moves++;
  s.idle++;
  return { recycled: false, cards };
}
function pWon(s) { return s.found.every((f) => f.length === 13); }
function pCanFinish(s) { return !s.stock.length && !s.waste.length && s.tab.every((col) => col.every((c) => s.up[c])) && !pWon(s); }
/** Where a tapped card (and the cards on it) should go: a foundation first, then a column. */
function pTapTarget(s, from, idx) {
  const run = pRun(s, from, idx);
  if (!run) return null;
  if (run.length === 1 && from[0] !== "f") { const f = "f" + cSuit(run[0]); if (pFits(s, run, f)) return f; }
  let empty = null;
  for (let i = 0; i < 7; i++) {
    const t = "t" + i;
    if (t === from || !pFits(s, run, t)) continue;
    if (s.tab[i].length) return t;
    if (empty === null && !(from[0] === "t" && idx === 0)) empty = t;
  }
  return empty;
}
/** Useful moves, best first: [{ from, idx, to, why }]. Pointless shuffles (a king from one empty spot to
 * another, a run onto an equal spot that turns nothing over) are left out. */
function pMoves(s) {
  const out = [];
  const tops = [];
  if (s.waste.length) tops.push(["w", s.waste.length - 1]);
  for (let i = 0; i < 7; i++) if (s.tab[i].length) tops.push(["t" + i, s.tab[i].length - 1]);
  for (const [from, idx] of tops) {
    const c = pPile(s, from)[idx], f = "f" + cSuit(c);
    if (pFits(s, [c], f)) out.push({ from, idx, to: f, why: from === "w" ? 2 : 1 });
  }
  const kingWaiting = (s.waste.length && cRank(s.waste[s.waste.length - 1]) === 13) || s.tab.some((col) => { for (let j = 1; j < col.length; j++) if (s.up[col[j]] && !s.up[col[j - 1]] && cRank(col[j]) === 13) return true; return false; });
  for (let i = 0; i < 7; i++) {
    const col = s.tab[i];
    for (let j = 0; j < col.length; j++) {
      if (!s.up[col[j]]) continue;
      const run = pRun(s, "t" + i, j);
      if (!run) continue;
      const reveals = j > 0 && !s.up[col[j - 1]];
      const empties = j === 0;
      for (let k = 0; k < 7; k++) {
        if (k === i || !pFits(s, run, "t" + k)) continue;
        const toEmpty = !s.tab[k].length;
        if (reveals) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 0, depth: j });
        else if (empties && !toEmpty && kingWaiting) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 4 });
        else if (!reveals && !empties && !toEmpty && j > 0) {
          // Moving part of a face-up run opens a card that could go to a foundation.
          const under = col[j - 1];
          if (pFits(s, [under], "f" + cSuit(under))) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 3 });
        }
      }
    }
  }
  if (s.waste.length) {
    const w = s.waste.length - 1;
    for (let k = 0; k < 7; k++) if (pFits(s, [s.waste[w]], "t" + k)) { out.push({ from: "w", idx: w, to: "t" + k, why: s.tab[k].length ? 5 : 6 }); break; }
  }
  out.sort((a, b) => a.why - b.why || (b.depth || 0) - (a.depth || 0));
  return out;
}
/** The cards that can come up on the waste by drawing alone (draw 3 skips some until a later pass). */
function pReachable(s) {
  if (s.draw === 1) return s.stock.concat(s.waste);
  const stock = s.stock.slice(), waste = s.waste.slice(), seen = [];
  if (waste.length) seen.push(waste[waste.length - 1]);
  const n = stock.length + waste.length, limit = 2 * (Math.ceil(n / 3) + 2);
  for (let i = 0; i < limit; i++) {
    if (!stock.length) { while (waste.length) stock.push(waste.pop()); continue; }
    for (let k = 0; k < 3 && stock.length; k++) waste.push(stock.pop());
    const top = waste[waste.length - 1];
    if (seen.indexOf(top) < 0) seen.push(top);
  }
  return seen;
}
/** Can a card waiting in the stock or the waste be played where things stand? */
function pStockHelps(s) {
  for (const c of pReachable(s)) {
    if (pFits(s, [c], "f" + cSuit(c))) return true;
    for (let k = 0; k < 7; k++) if (pFits(s, [c], "t" + k)) return true;
  }
  return false;
}
/** A steady player's next step: a move, "draw", or null when nothing is left to try. */
function pBot(s) {
  const m = pMoves(s);
  if (m.length) return m[0];
  if (!pStockHelps(s)) return null;
  if (s.idle > 2 * (Math.ceil((s.stock.length + s.waste.length) / s.draw) + 2)) return null;
  return "draw";
}
/** Nothing useful can happen: no move on the table and no card in the stock fits anywhere. */
function pStuck(s) { return !pWon(s) && !pMoves(s).length && !pStockHelps(s); }

function colX(i) { return (i - 3) * LAY.dx; }
function slotPos(p) {
  if (p === "s") return [colX(0), LAY.topY];
  if (p === "w") return [colX(1), LAY.topY];
  if (p[0] === "f") return [colX(3 + Number(p[1])), LAY.topY];
  return [colX(Number(p[1])), LAY.tabY];
}
function fanOf(s, i) {
  const col = s.tab[i];
  let downs = 0;
  for (const c of col) if (!s.up[c]) downs++;
  const ups = col.length - downs;
  if (ups <= 1) return LAY.fanMax;
  return Math.max(LAY.fanMin, Math.min(LAY.fanMax, (LAY.tabY - LAY.minY - downs * LAY.fanDown) / (ups - 1)));
}
/** Where every card belongs now: card -> [x, y, z]. */
function targets(st) {
  const s = st.s, out = [];
  s.stock.forEach((c, j) => { out[c] = [colX(0) - Math.floor(j / 8) * 0.02, LAY.topY + Math.floor(j / 8) * 0.02, 0.2 + j * 0.05]; });
  const wl = s.waste.length;
  s.waste.forEach((c, j) => { const k = s.draw === 3 ? Math.max(0, j - Math.max(0, wl - 3)) : 0; out[c] = [colX(1) + k * LAY.wasteFan, LAY.topY, 0.2 + j * 0.05]; });
  s.found.forEach((f, i) => f.forEach((c, j) => { out[c] = [colX(3 + i), LAY.topY, 0.2 + j * 0.05]; }));
  s.tab.forEach((col, i) => {
    const fan = fanOf(s, i);
    let y = LAY.tabY;
    col.forEach((c, j) => { out[c] = [colX(i), y, 0.2 + j * 0.05]; y -= s.up[c] ? fan : LAY.fanDown; });
  });
  return out;
}
/** Where the next card dropped on a pile would sit. */
function nextPos(st, p) {
  if (p[0] === "t") {
    const i = Number(p[1]), col = st.s.tab[i];
    if (!col.length) return slotPos(p);
    const t = st.tgt[col[col.length - 1]];
    return [t[0], t[1] - fanOf(st.s, i)];
  }
  return slotPos(p);
}
function kid(game, root, part) {
  if (!root) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find("Card " + part + " " + n);
}
function paintCard(game, card, c) {
  const red = cRed(c), r = cRank(c), col = red ? RED : BLACK;
  if (card.rank) { card.rank.setText(RANKS[r - 1]); card.rank.setColor(col); }
  if (card.suit) { card.suit.setText(SUITS[cSuit(c)]); card.suit.setColor(col); }
  if (card.pip) { card.pip.setText(r > 10 ? RANKS[r - 1] : SUITS[cSuit(c)]); card.pip.setColor(r > 10 ? (red ? "#A3122A" : "#14213D") : col); }
  if (card.court) { if (r > 10) { card.court.show(); card.court.setColor(red ? "#FFD8DC" : "#D9E4FF"); } else card.court.hide(); }
}
function spawnCards(st, game) {
  st.cards = [];
  for (let c = 0; c < 52; c++) {
    const a = game.spawn("Card", [colX(0), LAY.topY, 0.2]);
    const card = { a, rank: kid(game, a, "rank"), suit: kid(game, a, "suit"), pip: kid(game, a, "pip"), court: kid(game, a, "court"), back: kid(game, a, "back"), up: null, at: "" };
    paintCard(game, card, c);
    st.cards.push(card);
  }
}
function setFace(st, game, c, up, animate) {
  const card = st.cards[c];
  if (card.up === up) return;
  card.up = up;
  if (card.back) { if (up) card.back.hide(); else card.back.show(); }
  if (animate && up && card.a) { card.a.setScale(0.05, 1, 1); game.tween(card.a, { scale: [1, 1, 1] }, 0.14, { ease: "out" }); }
}
/** Moves every card to where it belongs (tweened), turning faces as needed. */
function layout(st, game, speed) {
  st.tgt = targets(st);
  const dragged = st.drag && st.drag.moved ? st.drag.run : [];
  for (let c = 0; c < 52; c++) {
    const card = st.cards[c], t = st.tgt[c];
    if (!t) continue;
    setFace(st, game, c, !!st.s.up[c], speed !== 0);
    if (dragged.indexOf(c) >= 0 || !card.a) continue;
    const key = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3);
    if (key === card.at) continue;
    card.at = key;
    if (!speed) { card.a.setPosition(t[0], t[1], t[2]); continue; }
    const p = card.a.position;
    card.a.setPosition(p[0], p[1], Math.max(p[2], 3 + t[2]));
    // The scale too: one tween per card, so this one replaces the turning one (setFace) and has to finish it.
    game.tween(card.a, { position: [t[0], t[1], 3 + t[2]], scale: [1, 1, 1] }, speed, { ease: "out", then: () => { if (card.at === key) card.a.setPosition(t[0], t[1], t[2]); } });
  }
  const slot = game.find("Stock again");
  if (slot) { if (!st.s.stock.length && st.s.waste.length) slot.show(); else slot.hide(); }
}
function clock(t) { const s = Math.floor(t); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function showVars(st, game) {
  game.set("score", st.s.score);
  game.set("moves", st.s.moves);
  game.set("cardsHome", st.s.found.reduce((n, f) => n + f.length, 0));
}

/** The card (and pile) under a point: the top-most face-up card, a face-down one, or the stock. */
function pickCard(st, w) {
  const s = st.s;
  let best = null, bz = -1;
  const consider = (from, idx, c) => {
    const t = st.tgt[c];
    if (!t || Math.abs(w[0] - t[0]) > CARD.w / 2 + 0.04 || Math.abs(w[1] - t[1]) > CARD.h / 2 + 0.04) return;
    if (t[2] > bz) { bz = t[2]; best = { from, idx, c }; }
  };
  if (s.waste.length) consider("w", s.waste.length - 1, s.waste[s.waste.length - 1]);
  s.found.forEach((f, i) => { if (f.length) consider("f" + i, f.length - 1, f[f.length - 1]); });
  s.tab.forEach((col, i) => col.forEach((c, j) => consider("t" + i, j, c)));
  if (best) return best;
  const sp = slotPos("s");
  if (Math.abs(w[0] - sp[0]) <= CARD.w / 2 + 0.06 && Math.abs(w[1] - sp[1]) <= CARD.h / 2 + 0.06) return { from: "s", idx: -1, c: -1 };
  return null;
}

function remember(st) { st.history.push(JSON.stringify(st.s)); if (st.history.length > 400) st.history.shift(); }

function startClock(st) { if (!st.running && !st.view) st.running = true; }

function drawStock(st, game) {
  if (st.over || st.auto) return;
  remember(st);
  const r = pDraw(st.s);
  if (!r) { st.history.pop(); if (!st.view) { game.sound("fail", 0.3); game.popText("Stock is empty", [colX(0), LAY.topY - 1, 6], { color: "#FFFFFF", size: 0.4 }); } return; }
  startClock(st);
  if (r.recycled) { game.sound("whoosh", 0.5); if (!st.view && st.s.draw === 1) game.popText("-20", [colX(0), LAY.topY - 0.9, 6], { color: "#FFB3B3", size: 0.45 }); }
  else game.sound("click", 0.45);
  layout(st, game, 0.16);
  afterMove(st, game);
}

function doMove(st, game, from, idx, to) {
  if (st.over) return false;
  remember(st);
  const r = pMove(st.s, from, idx, to);
  if (!r) { st.history.pop(); return false; }
  startClock(st);
  layout(st, game, 0.16);
  const d = st.tgt[r.run[0]];
  if (!st.view) {
    if (to[0] === "f") {
      const rank = cRank(r.run[0]);
      game.note(["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6", "F6", "G6", "A6"][rank - 1], 0.18, { wave: "triangle", volume: 0.35 });
      game.burst([d[0], d[1], 6], { color: "#FFD166", color2: "#FFFFFF", count: rank === 13 ? 40 : 14, speed: rank === 13 ? 4 : 2.2, shape: "star" });
      if (rank === 13) { game.popText(SUITS[cSuit(r.run[0])] + " done!", [d[0], d[1] - 1.1, 6], { color: "#FFE08A", size: 0.5 }); game.sound("combo", 0.6); }
      else if (r.pts > 0) game.popText("+" + r.pts, [d[0], d[1] - 0.9, 6], { color: "#FFFFFF", size: 0.4 });
    } else {
      game.sound("place", 0.5);
      if (r.pts > 0) game.popText("+" + r.pts, [d[0], d[1] + 0.5, 6], { color: "#FFFFFF", size: 0.4 });
    }
    if (r.flipped >= 0) game.wait(0.12, () => game.sound("pop", 0.35));
    game.vibrate(6);
  } else game.sound("click", 0.15);
  afterMove(st, game);
  return true;
}

function afterMove(st, game) {
  showVars(st, game);
  if (pWon(st.s)) { win(st, game); return; }
  if (pCanFinish(st.s) && !st.auto) {
    st.auto = true; st.autoT = 0;
    if (!st.view) { game.popText("Finishing…", [0, 0, 6], { color: "#FFE08A", size: 0.6 }); game.sound("whoosh", 0.5); }
    return;
  }
  if (!st.view && pStuck(st.s)) { st.stuckAt = st.t; game.wait(0.7, () => { if (st.stuckAt >= 0 && pStuck(st.s)) lose(st, game); }); }
}

function tapCard(st, game, hit) {
  if (hit.from === "s") { drawStock(st, game); return; }
  const to = pTapTarget(st.s, hit.from, hit.idx);
  if (to && doMove(st, game, hit.from, hit.idx, to)) return;
  const card = st.cards[hit.c];
  if (card && card.a) card.a.flash("#FFB3B3", 0.12);
  game.sound("fail", 0.25);
}

function press(st, game, w) {
  if (st.view) return;
  if (st.over) { if (st.cascade && !st.cascade.shown) showResults(st, game); return; }
  if (st.auto || !w) return;
  const hit = pickCard(st, w);
  if (!hit) return;
  if (hit.from === "s") { st.drag = { stock: true }; return; }
  const run = pRun(st.s, hit.from, hit.idx);
  if (!run) { const card = st.cards[hit.c]; if (card && card.a) card.a.flash("#FFFFFF", 0.1); return; }
  const b = st.tgt[run[0]];
  st.drag = { from: hit.from, idx: hit.idx, c: hit.c, run, sx: w[0], sy: w[1], bx: b[0], by: b[1], moved: false, x: b[0], y: b[1] };
}
function dragTo(st, game, w) {
  const d = st.drag;
  if (!d || d.stock || !w) return;
  const dx = w[0] - d.sx, dy = w[1] - d.sy;
  if (!d.moved && Math.hypot(dx, dy) < 0.15) return;
  if (!d.moved) { d.moved = true; game.sound("click", 0.25); }
  d.x = d.bx + dx; d.y = d.by + dy;
  d.run.forEach((c, k) => { const a = st.cards[c].a; if (a) a.setPosition(d.x, d.y - k * 0.42, 4 + k * 0.05); st.cards[c].at = ""; });
}
function release(st, game, w) {
  const d = st.drag;
  st.drag = null;
  if (!d) return;
  if (d.stock) { const hit = w ? pickCard(st, w) : null; if (hit && hit.from === "s") drawStock(st, game); return; }
  if (!d.moved) { tapCard(st, game, { from: d.from, idx: d.idx, c: d.c }); return; }
  // Dropped: the nearest pile within reach that takes the run.
  let best = null, bd = 1.25;
  for (const p of ["f0", "f1", "f2", "f3", "t0", "t1", "t2", "t3", "t4", "t5", "t6"]) {
    if (p === d.from || !pFits(st.s, d.run, p)) continue;
    const n = nextPos(st, p), dd = Math.hypot((n[0] - d.x) * 1.2, n[1] - d.y);
    if (dd < bd) { bd = dd; best = p; }
  }
  if (best && doMove(st, game, d.from, d.idx, best)) return;
  game.sound("pop", 0.3);
  layout(st, game, 0.18);
}
/** A touch taken away (in a game feed: a vertical swipe to the next game): no tap, no drop. */
function letGo(st, game) {
  const d = st.drag;
  st.drag = null;
  if (d && d.moved) layout(st, game, 0.18);
}

function undo(st, game) {
  if (st.over || st.auto || st.view) return;
  if (!st.history.length) { game.popText("Nothing to undo", [0, LAY.minY, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  st.s = JSON.parse(st.history.pop());
  st.undos++; st.stuckAt = -1;
  game.sound("whoosh", 0.4);
  layout(st, game, 0.16);
  showVars(st, game);
}
function hint(st, game) {
  if (st.over || st.auto || st.view) return;
  st.hints++;
  const m = pMoves(st.s)[0];
  if (m) {
    const run = pRun(st.s, m.from, m.idx), n = nextPos(st, m.to);
    run.forEach((c) => { const a = st.cards[c].a; if (a) a.flash("#FFE08A", 0.35); });
    const dest = pPile(st.s, m.to);
    if (dest.length) { const a = st.cards[dest[dest.length - 1]].a; if (a) game.wait(0.3, () => a.flash("#9BF6B0", 0.35)); }
    game.burst([n[0], n[1], 6], { color: "#9BF6B0", color2: "#FFFFFF", count: 12, speed: 1.6 });
    game.sound("select", 0.4);
    return m;
  }
  if (pStockHelps(st.s)) {
    const sp = slotPos("s");
    game.popText(st.s.stock.length ? "Draw a card" : "Turn the stock over", [sp[0] + 1.2, sp[1] - 1.1, 6], { color: "#FFE08A", size: 0.42 });
    const top = st.s.stock[st.s.stock.length - 1];
    if (top !== undefined && st.cards[top].a) st.cards[top].a.flash("#FFE08A", 0.35);
    game.sound("select", 0.4);
    return "draw";
  }
  game.popText("No moves left · try Undo", [0, 0, 6], { color: "#FFB3B3", size: 0.45 });
  game.sound("fail", 0.4);
  return null;
}

function dealKey(st) { return "deal" + st.s.draw; }
function nextDeal(st, game) {
  const k = dealKey(st), list = DEALS[st.s.draw];
  game.set(k, (Math.floor(Number(game.get(k) || 0)) + 1) % list.length);
  game.add("saveTick", 1);
}

function win(st, game) {
  if (st.over) return;
  st.over = true; st.auto = false; st.running = false;
  if (st.view) { startCascade(st, game); return; }
  const secs = Math.max(1, Math.round(st.t)), draw = st.s.draw, par = PAR[draw];
  const bonus = Math.max(0, Math.round((par * 2 - secs) * 2));
  const total = st.s.score + bonus;
  const fast = secs <= par, clean = st.undos === 0 && st.hints === 0;
  const stars = 1 + (fast ? 1 : 0) + (clean ? 1 : 0);
  const bestKey = "bestScore" + draw, best = Number(game.get(bestKey) || 0);
  const isBest = total > best;
  if (isBest) game.set(bestKey, total);
  game.add("wins" + draw, 1);
  nextDeal(st, game);
  game.set("score", total);
  game.set("won", true);
  game.set("resultTitle", stars === 3 ? "Flawless!" : "You won!");
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("resultLine1", "Score " + total + (isBest ? "  · new best!" : "  · best " + Math.max(best, total)));
  game.set("resultLine2", clock(secs) + " (" + (fast ? "under " + clock(par) + " ✓" : "par " + clock(par) + " ✗") + ")  ·  " + st.s.moves + " moves  ·  " + (clean ? "no undo or hints ✓" : "undo/hints used ✗") + "  ·  time bonus " + bonus);
  game.sound("clear", 0.9);
  game.wait(0.4, () => game.sound("cheer", 0.6));
  game.flash("#FFFFFF", 0.2);
  startCascade(st, game);
}
function lose(st, game) {
  if (st.over) return;
  st.over = true; st.running = false;
  const home = st.s.found.reduce((n, f) => n + f.length, 0);
  game.set("won", false);
  game.set("resultTitle", "No moves left");
  game.set("resultStars", "");
  game.set("resultLine1", home + " of 52 cards home");
  game.set("resultLine2", "Every deal here can be won: try it again, and turn face-down cards over early");
  game.sound("over", 0.7);
  game.shake(0.12, 0.3);
  game.wait(1.0, () => game.showScreen("Results"));
}
/** A feed run's clock ran out: the run ends with the score so far (the Results screen is the feed's end). */
function timeUp(st, game) {
  if (st.over) return;
  st.over = true; st.running = false; st.auto = false;
  letGo(st, game);
  const home = st.s.found.reduce((n, f) => n + f.length, 0);
  game.set("clock", "0:00");
  game.set("won", false);
  game.set("resultTitle", "Time's up");
  game.set("resultStars", "");
  game.set("resultLine1", "Score " + st.s.score + "  ·  " + home + " of 52 cards home");
  game.set("resultLine2", "Turn face-down cards over early and send cards home as soon as they fit");
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}
function showResults(st, game) {
  if (!st.cascade || st.cascade.shown) return;
  st.cascade.shown = true;
  if (!st.view) game.showScreen("Results");
}
/** The win: cards leap off the foundations one by one and bounce down the table. */
function startCascade(st, game) {
  const order = [];
  for (let r = 12; r >= 0; r--) for (let i = 0; i < 4; i++) { const c = st.s.found[i][r]; if (c !== undefined) order.push(c); }
  st.cascade = { order, next: 0, t: 0, flying: [], shown: false, end: -1 };
}
function stepCascade(st, game, dt) {
  const k = st.cascade;
  k.t += dt;
  while (k.next < k.order.length && k.t >= k.next * 0.09) {
    const c = k.order[k.next++], card = st.cards[c];
    if (!card.a) continue;
    const p = card.a.position;
    card.at = "";
    k.flying.push({ c, x: p[0], y: p[1], z: 6 + k.next * 0.02, vx: (st.rnd() < 0.5 ? -1 : 1) * (1.4 + st.rnd() * 2.6), vy: 1 + st.rnd() * 4 });
    if (!st.view && k.next % 4 === 1) game.note(["C5", "E5", "G5", "C6"][Math.floor(k.next / 4) % 4], 0.12, { wave: "triangle", volume: 0.15 });
  }
  for (const f of k.flying) {
    if (f.done) continue;
    f.vy -= 20 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
    if (f.y < LAY.floorY) { f.y = LAY.floorY; f.vy = Math.abs(f.vy) * 0.72; }
    if (Math.abs(f.x) > 5) f.done = true;
    const a = st.cards[f.c].a;
    if (a) a.setPosition(f.x, f.y, f.z);
  }
  if (k.next >= k.order.length && k.flying.every((f) => f.done)) {
    if (k.end < 0) k.end = k.t;
    if (k.t - k.end > (st.view ? 1.5 : 0.4)) {
      if (st.view) newShowcaseDeal(st, game); else showResults(st, game);
    }
  } else if (k.t > 12) showResults(st, game);
}

function deal(st, game, seed, draw) {
  st.s = pDeal(seed, draw);
  st.history = []; st.undos = 0; st.hints = 0; st.t = 0; st.running = false; st.over = false; st.auto = false; st.autoT = 0; st.cascade = null; st.stuckAt = -1; st.drag = null;
  for (const card of st.cards) card.at = "";
  // Deal animation: every card flies from the stock to its place, column by column.
  st.tgt = targets(st);
  const sp = slotPos("s");
  for (let c = 0; c < 52; c++) {
    const card = st.cards[c];
    card.up = null;
    setFace(st, game, c, false, false);
    if (card.a) card.a.setPosition(sp[0], sp[1], 0.2 + c * 0.01);
  }
  let k = 0;
  st.s.tab.forEach((col) => col.forEach((c) => {
    const card = st.cards[c], t = st.tgt[c], up = st.s.up[c];
    card.at = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3);
    const delay = 0.15 + k++ * 0.035;
    game.wait(delay, () => {
      if (card.a) game.tween(card.a, { position: [t[0], t[1], t[2]] }, 0.22, { ease: "out" });
      if (!st.view && k % 3 === 0) game.sound("click", 0.15);
      if (up) game.wait(0.22, () => setFace(st, game, c, true, true));
    });
  }));
  st.s.stock.forEach((c) => { const t = st.tgt[c]; st.cards[c].at = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3); if (st.cards[c].a) st.cards[c].a.setPosition(t[0], t[1], t[2]); });
  st.dealtAt = 0.2 + k * 0.035 + 0.3;
  showVars(st, game);
}
function newShowcaseDeal(st, game) {
  const list = DEALS[1];
  st.showIdx = (st.showIdx + 1) % list.length;
  deal(st, game, list[st.showIdx], 1);
}

behaviour("Patience", {
  settings: { seed: 0, draw: 0, view: 0 },
  start(me, game) {
    const st = this;
    // In a game feed the preview card is the showcase (the steady player plays it); a run is one quick deal on the clock.
    st.view = Number(st.view) === 1 || game.feed.mode === "preview";
    st.feed = !st.view && game.feed.mode === "play";
    st.rnd = makeRng(st.seed || 0);
    st.t = 0; st.clock = -1;
    spawnCards(st, game);
    const draw = Number(st.draw) === 3 || (!Number(st.draw) && !st.feed && Number(game.get("drawMode")) === 3) ? 3 : 1;
    let seed;
    if (st.view) { st.showIdx = Math.floor(st.rnd() * 10); seed = DEALS[1][st.showIdx]; }
    else if (Number(st.seed)) seed = Number(st.seed);
    else if (st.feed) seed = DEALS[draw][Math.floor(game.random(0, FEED.deals)) % FEED.deals];
    else {
      const list = DEALS[draw];
      const idx = Math.max(0, Math.floor(Number(game.get("deal" + draw) || 0))) % list.length;
      seed = list[idx];
    }
    deal(st, game, seed, st.view ? 1 : draw);
    if (!st.view) {
      const idx = Math.max(0, Math.floor(Number(game.get("deal" + draw) || 0))) % DEALS[draw].length;
      game.set("dealLabel", "Deal " + (idx + 1) + " · Draw " + draw);
      game.set("won", false);
      game.set("clock", "0:00");
    }
    // A feed run's clock counts down from the first second.
    if (st.feed) { st.running = true; game.set("clock", clock(FEED.secs)); }
    me.undo = () => undo(st, game);
    me.hint = () => hint(st, game);
    me.newDeal = () => { if (!st.view) { nextDeal(st, game); game.restartScene(); } };
    st.core = {
      state: () => st.s,
      setState: (s) => { st.s = s; layout(st, game, 0); afterMove(st, game); },
      pos: (c) => st.tgt[c],
      // A finger on a card's top strip (the part a fanned column shows).
      tap: (from, idx) => { const pile = from === "s" ? null : pPile(st.s, from); const c = pile ? pile[idx] : -1; const w = c >= 0 ? st.tgt[c] : slotPos("s"); press(st, game, [w[0], w[1] + 0.5, 0]); release(st, game, [w[0], w[1] + 0.5, 0]); },
      drag: (from, idx, to) => {
        const c = pPile(st.s, from)[idx], b = [st.tgt[c][0], st.tgt[c][1] + 0.5], n = nextPos(st, to);
        press(st, game, [b[0], b[1], 0]);
        dragTo(st, game, [b[0] + 0.3, b[1] - 0.3, 0]);
        dragTo(st, game, [n[0], n[1], 0]);
        release(st, game, [n[0], n[1], 0]);
      },
      botStep: () => {
        const b = pBot(st.s);
        if (!b) return null;
        if (b === "draw") st.core.tap("s", -1); else st.core.drag(b.from, b.idx, b.to);
        return b;
      },
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.running) {
      st.t += dt;
      const shown = Math.floor(st.t);
      if (shown !== st.clock) { st.clock = shown; game.set("clock", st.feed ? clock(Math.max(0, FEED.secs - shown)) : clock(st.t)); }
      if (st.feed && st.t >= FEED.secs && !st.over && !st.auto) timeUp(st, game);
    }
    if (st.cascade) { stepCascade(st, game, dt); return; }
    if (st.auto && !st.over) {
      st.autoT += dt;
      if (st.autoT >= 0.09) {
        st.autoT = 0;
        let best = null;
        st.s.tab.forEach((col, i) => { if (!col.length) return; const c = col[col.length - 1]; if (pFits(st.s, [c], "f" + cSuit(c)) && (!best || cRank(c) < cRank(best.c))) best = { from: "t" + i, idx: col.length - 1, c }; });
        if (best) doMove(st, game, best.from, best.idx, "f" + cSuit(best.c));
        else st.auto = false;
      }
      return;
    }
    if (st.view && !st.over && st.t >= 0) {
      st.botT = (st.botT || 0) + dt;
      st.showT = (st.showT || 0) + dt;
      if (st.showT > st.dealtAt && st.botT > 0.45) {
        st.botT = 0;
        const b = pBot(st.s);
        if (b === "draw") drawStock(st, game);
        else if (b) doMove(st, game, b.from, b.idx, b.to);
        else newShowcaseDeal(st, game);
        if (st.over) st.showT = 0;
      }
    }
  },
  on: {
    pointerDown(me, game, p) { press(this, game, p && p.world); },
    pointerMove(me, game, p) { dragTo(this, game, p && p.world); },
    pointerUp(me, game, p) { if (p && p.cancelled) letGo(this, game); else release(this, game, p && p.world); },
  },
});

},
};
