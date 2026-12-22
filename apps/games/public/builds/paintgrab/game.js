/* Paint Grab: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_1v9o9pf","name":"Paint Grab","mode":"2d","start":"s_9d0zjvr","scenes":[{"id":"s_9d0zjvr","name":"Menu","mode":"2d","look":"flat","objects":[{"id":"o_782m7m6","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":6.6,"near":0.1,"far":60,"clearColor":"#B9C3DB","main":true}},{"id":"o_t66xez0","name":"Menu floor","kind":"sprite","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#EEF2F8","width":14,"height":20},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_1kc74a3","name":"Menu land 1","kind":"sprite","parent":null,"position":[-2.2,3.4,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#4D9BFF","width":3.6,"height":2.8},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_c6n1rq8","name":"Menu land 2","kind":"sprite","parent":null,"position":[2.4,2.2,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFC93C","width":2.6,"height":3.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_qwrf0w4","name":"Menu land 3","kind":"sprite","parent":null,"position":[-1.8,-3.6,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#34D17E","width":3.2,"height":2.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_uqhnvsn","name":"Menu land 4","kind":"sprite","parent":null,"position":[0.2,-0.3,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FF6B8B","width":2.4,"height":2.4},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_a2220xc","name":"Menu land 5","kind":"sprite","parent":null,"position":[2.6,-4.2,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#B467FF","width":2,"height":2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_xohve1r","name":"Menu trail","kind":"sprite","parent":null,"position":[1.25,0.9,0.06],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FF6B8B","width":0.45,"height":2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_1e52djg","name":"Menu trail 2","kind":"sprite","parent":null,"position":[0.1,1.7,0.06],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FF6B8B","width":2.3,"height":0.45},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_70k6y96","name":"Menu rival trail","kind":"sprite","parent":null,"position":[-4.4,3.2,0.06],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#4D9BFF","width":0.45,"height":3.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_khjlt7b","name":"Menu square","kind":"sprite","parent":null,"position":[-1,1.7,0.2],"rotation":[0,0,90],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_jhm6wkl","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":2.2}}],"sprite":{"color":"#E8385F","width":0.62,"height":0.62},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Your square, bobbing."},{"id":"o_i9kdy6w","name":"Menu square shadow","kind":"sprite","parent":"o_khjlt7b","position":[0.06,-0.08,-0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#5A6488","width":0.66,"height":0.66},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ztpjzqc","name":"Menu square shine","kind":"sprite","parent":"o_khjlt7b","position":[-0.17,-0.17,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.1,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_a5n4puh","name":"Menu square eye left","kind":"sprite","parent":"o_khjlt7b","position":[-0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_fcvhzzh","name":"Menu square eye right","kind":"sprite","parent":"o_khjlt7b","position":[0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_e7u9t6v","name":"Menu square pupil left","kind":"sprite","parent":"o_khjlt7b","position":[-0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_f5ldqcs","name":"Menu square pupil right","kind":"sprite","parent":"o_khjlt7b","position":[0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_r7yisnm","name":"Menu rival","kind":"sprite","parent":null,"position":[-4.4,1.4,0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_nhso1qg","kind":"builtin","ref":"shuttleMove","name":"Back and forth","on":true,"settings":{"dx":0,"dy":3.6,"dz":0,"seconds":2.2,"pause":0.4,"ease":"smooth"}}],"sprite":{"color":"#2C6FD6","width":0.62,"height":0.62},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"A rival sliding up and down beside its land (Back and forth built-in)."},{"id":"o_5uzjnzq","name":"Menu rival shadow","kind":"sprite","parent":"o_r7yisnm","position":[0.06,-0.08,-0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#5A6488","width":0.66,"height":0.66},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ss133y1","name":"Menu rival shine","kind":"sprite","parent":"o_r7yisnm","position":[-0.17,-0.17,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.1,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ks0dcao","name":"Menu rival eye left","kind":"sprite","parent":"o_r7yisnm","position":[-0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_axqn9op","name":"Menu rival eye right","kind":"sprite","parent":"o_r7yisnm","position":[0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_pfsw4nh","name":"Menu rival pupil left","kind":"sprite","parent":"o_r7yisnm","position":[-0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_b67k9na","name":"Menu rival pupil right","kind":"sprite","parent":"o_r7yisnm","position":[0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_s0hoead","name":"Star counter","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_ugpo5uh","kind":"script","ref":"scr_ojpsqtm","name":"Level picker","on":true,"settings":{"count":8,"playScene":"Play"}}],"about":"Runs the Level picker with no tiles here, so the menu can show the star total."}],"rules":[{"id":"r_92k2ezf","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_c2khw7m"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#B9C3DB","horizon":"#B9C3DB"},"post":{"enabled":true,"bloom":0.15,"bloomThreshold":0.85,"vignette":0.18,"saturation":1.08,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.1},"about":"The title: a floor painted in everyone's colours, a rival sliding along its trail, your square in the middle."},{"id":"s_bve54wh","name":"Levels","mode":"2d","look":"flat","objects":[{"id":"o_db0aq13","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":6.6,"near":0.1,"far":60,"clearColor":"#B9C3DB","main":true}},{"id":"o_zcjud5c","name":"Level 1 goal","kind":"text","parent":null,"position":[-1.2999999999999998,1.7799999999999998,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"20% · 2 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_kr2gpz2","name":"Level 2 goal","kind":"text","parent":null,"position":[1.2999999999999998,1.7799999999999998,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"24% · 3 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_4z5bux1","name":"Level 3 goal","kind":"text","parent":null,"position":[-1.2999999999999998,-0.42000000000000026,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"28% · 3 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_5k6vdn2","name":"Level 4 goal","kind":"text","parent":null,"position":[1.2999999999999998,-0.42000000000000026,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"32% · 4 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_hv5dg0g","name":"Level 5 goal","kind":"text","parent":null,"position":[-1.2999999999999998,-2.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"36% · 4 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_hot78ip","name":"Level 6 goal","kind":"text","parent":null,"position":[1.2999999999999998,-2.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"40% · 5 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_nm94g2g","name":"Level 7 goal","kind":"text","parent":null,"position":[-1.2999999999999998,-4.82,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"45% · 5 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_b2qz2ts","name":"Level 8 goal","kind":"text","parent":null,"position":[1.2999999999999998,-4.82,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"50% · 6 rivals","size":0.2,"color":"#2A3050","align":"center"}},{"id":"o_bjhwaqu","name":"Level 1","kind":"sprite","parent":null,"position":[-1.2999999999999998,2.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 1: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_pori35z","name":"Level 1 edge","kind":"sprite","parent":"o_bjhwaqu","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_1g01d7l","name":"Level 1 label","kind":"text","parent":"o_bjhwaqu","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"1","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_2ot8qog","name":"Level 1 stars","kind":"text","parent":"o_bjhwaqu","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_n2i9v14","name":"Level 1 info","kind":"text","parent":"o_bjhwaqu","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_3klg8q6","name":"Level 1 lock","kind":"sprite","parent":"o_bjhwaqu","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_7harxfe","name":"Level 2","kind":"sprite","parent":null,"position":[1.2999999999999998,2.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 2: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_0ap89ta","name":"Level 2 edge","kind":"sprite","parent":"o_7harxfe","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_p50tfv3","name":"Level 2 label","kind":"text","parent":"o_7harxfe","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"2","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_yn4vgkg","name":"Level 2 stars","kind":"text","parent":"o_7harxfe","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_ye09j8v","name":"Level 2 info","kind":"text","parent":"o_7harxfe","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_37ji7om","name":"Level 2 lock","kind":"sprite","parent":"o_7harxfe","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_r6m89dq","name":"Level 3","kind":"sprite","parent":null,"position":[-1.2999999999999998,0.6999999999999998,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 3: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_x99lhyx","name":"Level 3 edge","kind":"sprite","parent":"o_r6m89dq","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_zwq4nda","name":"Level 3 label","kind":"text","parent":"o_r6m89dq","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"3","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_bvs7mdy","name":"Level 3 stars","kind":"text","parent":"o_r6m89dq","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_oh1oxrk","name":"Level 3 info","kind":"text","parent":"o_r6m89dq","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_9gzj2s1","name":"Level 3 lock","kind":"sprite","parent":"o_r6m89dq","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_4pt1g5n","name":"Level 4","kind":"sprite","parent":null,"position":[1.2999999999999998,0.6999999999999998,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 4: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_97m15m9","name":"Level 4 edge","kind":"sprite","parent":"o_4pt1g5n","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_qyafsg8","name":"Level 4 label","kind":"text","parent":"o_4pt1g5n","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"4","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_eyaiibt","name":"Level 4 stars","kind":"text","parent":"o_4pt1g5n","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_377gtpi","name":"Level 4 info","kind":"text","parent":"o_4pt1g5n","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_bejz3s9","name":"Level 4 lock","kind":"sprite","parent":"o_4pt1g5n","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_o1b5ued","name":"Level 5","kind":"sprite","parent":null,"position":[-1.2999999999999998,-1.5,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 5: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_taauv11","name":"Level 5 edge","kind":"sprite","parent":"o_o1b5ued","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_kiss5ja","name":"Level 5 label","kind":"text","parent":"o_o1b5ued","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"5","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_dna1q5d","name":"Level 5 stars","kind":"text","parent":"o_o1b5ued","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_yizqxra","name":"Level 5 info","kind":"text","parent":"o_o1b5ued","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_ajczhik","name":"Level 5 lock","kind":"sprite","parent":"o_o1b5ued","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_v731kn6","name":"Level 6","kind":"sprite","parent":null,"position":[1.2999999999999998,-1.5,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 6: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_s25o8xo","name":"Level 6 edge","kind":"sprite","parent":"o_v731kn6","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_1ng1zv8","name":"Level 6 label","kind":"text","parent":"o_v731kn6","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"6","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_4vbdcll","name":"Level 6 stars","kind":"text","parent":"o_v731kn6","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_igpy9ac","name":"Level 6 info","kind":"text","parent":"o_v731kn6","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_a7l2c5n","name":"Level 6 lock","kind":"sprite","parent":"o_v731kn6","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_b71h4fr","name":"Level 7","kind":"sprite","parent":null,"position":[-1.2999999999999998,-3.6999999999999997,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 7: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_tfztbfs","name":"Level 7 edge","kind":"sprite","parent":"o_b71h4fr","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_25epjxd","name":"Level 7 label","kind":"text","parent":"o_b71h4fr","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"7","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_y3rnlhw","name":"Level 7 stars","kind":"text","parent":"o_b71h4fr","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_s0rewiz","name":"Level 7 info","kind":"text","parent":"o_b71h4fr","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_txrbgf6","name":"Level 7 lock","kind":"sprite","parent":"o_b71h4fr","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_1ve5ysj","name":"Level 8","kind":"sprite","parent":null,"position":[1.2999999999999998,-3.6999999999999997,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#888888","width":2.3,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Level 8: tap to play. The Level picker colours it and fills in its stars."},{"id":"o_f88jid7","name":"Level 8 edge","kind":"sprite","parent":"o_1ve5ysj","position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":2.44,"height":2.04},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_qiv52wu","name":"Level 8 label","kind":"text","parent":"o_1ve5ysj","position":[0,0.38,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"8","size":0.6,"color":"#FFFFFF","align":"center"}},{"id":"o_u3rwn9h","name":"Level 8 stars","kind":"text","parent":"o_1ve5ysj","position":[0,-0.22,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"☆☆☆","size":0.38,"color":"#FFE27A","align":"center"}},{"id":"o_8oiadqc","name":"Level 8 info","kind":"text","parent":"o_1ve5ysj","position":[0,-0.62,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"","size":0.26,"color":"#FFFFFF","align":"center"}},{"id":"o_e4a3uv7","name":"Level 8 lock","kind":"sprite","parent":"o_1ve5ysj","position":[0.782,-0.45599999999999996,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.55,"height":0.64,"asset":"a_bfh2ym5"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_emceqxi","name":"Level picker","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_kbjov4g","kind":"script","ref":"scr_ojpsqtm","name":"Level picker","on":true,"settings":{"count":8,"playScene":"Play","tileColor":"#E8385F","doneColor":"#2FA56B","lockedColor":"#8F9BBD","perfectColor":"#E0A100"}}],"about":"Runs the level select (the Level picker script)."}],"rules":[{"id":"r_wnw6ef6","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_7um9mut"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#B9C3DB","horizon":"#B9C3DB"},"post":{"enabled":true,"bloom":0.15,"bloomThreshold":0.85,"vignette":0.18,"saturation":1.08,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.1},"about":"The level select: one tile per level, coloured by the Level picker from the saved progress. Tap an open tile to play it."},{"id":"s_fcsczuv","name":"Play","mode":"2d","look":"flat","objects":[{"id":"o_ja8xwv3","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":6.6,"near":0.1,"far":60,"clearColor":"#B9C3DB","main":true}},{"id":"o_oktnmo7","name":"Floor colour","kind":"sprite","parent":null,"position":[0,0,-0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#EEF2F8","width":21.6,"height":21.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The floor colour under the checkers.","ignoreTaps":true},{"id":"o_pgz7mdg","name":"Floor","kind":"sprite","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_dro6oh4","kind":"builtin","ref":"paintGrid","name":"Paint grid","on":true,"settings":{"cols":24,"rows":24,"colors":"none,#E2E7F1","smooth":false}}],"sprite":{"color":"#EEF2F8","width":21.6,"height":21.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The floor; a Paint grid draws the checkers on it.","ignoreTaps":true},{"id":"o_h4wune2","name":"Board","kind":"sprite","parent":null,"position":[0,0,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_gnzhdqq","kind":"builtin","ref":"paintGrid","name":"Paint grid","on":true,"settings":{"cols":48,"rows":48,"colors":"none,#FF6B8B,#4D9BFF,#FFC93C,#34D17E,#B467FF,#FF9447,#2CCFE8,none,#FF6B8B99,#4D9BFF99,#FFC93C99,#34D17E99,#B467FF99,#FF944799,#2CCFE899","smooth":false}}],"sprite":{"color":"#FFFFFF","width":21.6,"height":21.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Everyone's land and trails: a Paint grid, one cell per square of floor.","ignoreTaps":true},{"id":"o_t0lznnx","name":"Wall top","kind":"sprite","parent":null,"position":[0,11.05,0.1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8F9BBD","width":22.6,"height":0.5},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true,"about":"The arena wall: nobody gets past it."},{"id":"o_yya7vqb","name":"Wall bottom","kind":"sprite","parent":null,"position":[0,-11.05,0.1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8F9BBD","width":22.6,"height":0.5},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true,"about":"The arena wall: nobody gets past it."},{"id":"o_22ep8oo","name":"Wall left","kind":"sprite","parent":null,"position":[-11.05,0,0.1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8F9BBD","width":0.5,"height":21.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true,"about":"The arena wall: nobody gets past it."},{"id":"o_z4xyejl","name":"Wall right","kind":"sprite","parent":null,"position":[11.05,0,0.1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#8F9BBD","width":0.5,"height":21.6},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true,"about":"The arena wall: nobody gets past it."},{"id":"o_liw8yo5","name":"Player","kind":"sprite","parent":null,"position":[0,0,0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#E8385F","width":0.62,"height":0.62},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"You. The Paint arena script moves you the way you drag."},{"id":"o_jj3ak86","name":"Player shadow","kind":"sprite","parent":"o_liw8yo5","position":[0.06,-0.08,-0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#5A6488","width":0.66,"height":0.66},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_gg768a4","name":"Player shine","kind":"sprite","parent":"o_liw8yo5","position":[-0.17,-0.17,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.1,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_3wfe8qv","name":"Player eye left","kind":"sprite","parent":"o_liw8yo5","position":[-0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_yrt2pa8","name":"Player eye right","kind":"sprite","parent":"o_liw8yo5","position":[0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_zes0ang","name":"Player pupil left","kind":"sprite","parent":"o_liw8yo5","position":[-0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_nrb72rl","name":"Player pupil right","kind":"sprite","parent":"o_liw8yo5","position":[0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_hiwjtx5","name":"Player name","kind":"text","parent":null,"position":[0,0.62,0.4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"You","size":0.32,"color":"#E8385F","align":"center"}},{"id":"o_6lvin6p","name":"Rival","kind":"sprite","parent":null,"position":[0,-60,0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#2C6FD6","width":0.62,"height":0.62},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Template: a rival square (the script colours it and moves it).","ignoreTaps":true},{"id":"o_4crbwd1","name":"Rival shadow","kind":"sprite","parent":"o_6lvin6p","position":[0.06,-0.08,-0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#5A6488","width":0.66,"height":0.66},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_e2qqjp4","name":"Rival shine","kind":"sprite","parent":"o_6lvin6p","position":[-0.17,-0.17,0.01],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.1,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_kwozmbf","name":"Rival eye left","kind":"sprite","parent":"o_6lvin6p","position":[-0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_cd5kkl5","name":"Rival eye right","kind":"sprite","parent":"o_6lvin6p","position":[0.13,0.14,0.02],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#FFFFFF","width":0.17,"height":0.2},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_mwqwuxz","name":"Rival pupil left","kind":"sprite","parent":"o_6lvin6p","position":[-0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_nnodg1k","name":"Rival pupil right","kind":"sprite","parent":"o_6lvin6p","position":[0.13,0.18,0.03],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#1E2340","width":0.08,"height":0.1},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_eh3vjlq","name":"Rival name","kind":"text","parent":null,"position":[0,-60,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"text":{"text":"Rival","size":0.3,"color":"#2C6FD6","align":"center"},"about":"Template: a rival's name tag.","ignoreTaps":true},{"id":"o_16gecrr","name":"Arena","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_xk08g8q","kind":"script","ref":"scr_okoej7k","name":"Paint arena","on":true,"settings":{"level":0}}],"about":"Runs the Paint arena script."}],"rules":[{"id":"r_fv30vc5","name":"Save progress","on":true,"when":[{"type":"varChanged","params":{"name":"progress"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"Whenever a level result is recorded, the progress is saved on the device."}],"hud":["sc_2xy0uyx"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#B9C3DB","horizon":"#B9C3DB"},"post":{"enabled":true,"bloom":0.15,"bloomThreshold":0.85,"vignette":0.18,"saturation":1.08,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.1},"about":"The arena: a tiled floor, the Board (a Paint grid holding everyone's land and trails), your square and the walls. The Arena object runs the Paint arena script, which spawns the rivals."}],"screens":[{"id":"sc_2xy0uyx","name":"Paint HUD","kind":"hud","elements":[{"id":"e_6maiuyt","type":"text","text":"{levelName}","anchor":"top","align":"left","color":"#2A3050"},{"id":"e_67ygejy","type":"text","text":"{pct}% / {target}%","anchor":"top","align":"center","size":"big","color":"#E8385F"},{"id":"e_fjgxh9j","type":"button","text":"II","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]},{"id":"e_dqg1c0h","type":"bar","bind":"pctBar","max":100,"anchor":"top","align":"center","color":"#E8385F"},{"id":"e_voovqjm","type":"text","text":"{lb1}","anchor":"top","align":"right","size":"small","color":"#2A3050"},{"id":"e_4clmwms","type":"text","text":"{lb2}","anchor":"top","align":"right","size":"small","color":"#2A3050"},{"id":"e_afmzox2","type":"text","text":"{lb3}","anchor":"top","align":"right","size":"small","color":"#2A3050"},{"id":"e_yoj9tm1","type":"text","text":"{lb4}","anchor":"top","align":"right","size":"small","color":"#2A3050"},{"id":"e_3bte7qb","type":"text","text":"⏱ {timeText}","anchor":"top","align":"left","size":"small","color":"#2A3050"},{"id":"e_8g6dudm","type":"text","text":"{steerHint}","anchor":"bottom","color":"#2A3050","showWhen":{"name":"claims","op":"lt","value":2}},{"id":"e_ysvcgve","type":"text","text":"Cross a rival's trail to cut them · keep yours safe","anchor":"bottom","size":"small","color":"#4A5375","showWhen":{"name":"claims","op":"lt","value":2}}],"pausesGame":false},{"id":"sc_5nzm6n3","name":"Pause","kind":"overlay","elements":[{"id":"e_fbnfnhn","type":"text","text":"Paused","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_ofbfm78","type":"text","text":"{levelName} · {pct}% of {target}%","anchor":"center","color":"#E3E8F5"},{"id":"e_djsn1si","type":"button","text":"Resume","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_7gdqu3c","type":"button","text":"Restart","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_rw01u5z","type":"button","text":"Levels","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Levels"}}]}],"background":"rgba(32,36,64,0.88)","pausesGame":true},{"id":"sc_hrwkyw9","name":"Results","kind":"overlay","elements":[{"id":"e_dcw86xd","type":"text","text":"{resultTitle}","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_m3hh10c","type":"text","text":"{resultStars}","anchor":"center","size":"huge","color":"#FFD23C","showWhen":{"name":"won","op":"eq","value":true}},{"id":"e_jb5602s","type":"text","text":"{resultLine1}","anchor":"center","size":"big","color":"#FFD23C"},{"id":"e_20kiz0m","type":"text","text":"{resultLine2}","anchor":"center","size":"small","color":"#E3E8F5"},{"id":"e_qgewyz2","type":"spacer","anchor":"center"},{"id":"e_sdcxi3m","type":"button","text":"Next level ▶","anchor":"center","size":"big","showWhen":{"name":"canNext","op":"eq","value":true},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"addVar","params":{"name":"level","value":1}},{"type":"save","params":{}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_8sc7snl","type":"button","text":"Retry","anchor":"center","size":"big","showWhen":{"name":"canNext","op":"eq","value":false},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_drr0t30","type":"button","text":"Retry","anchor":"center","style":"ghost","showWhen":{"name":"canNext","op":"eq","value":true},"actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"restartScene","params":{}}]},{"id":"e_s2abfap","type":"button","text":"Levels","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"goToScene","params":{"scene":"Levels"}}]}],"background":"rgba(32,36,64,0.88)","pausesGame":false},{"id":"sc_7um9mut","name":"Levels HUD","kind":"hud","elements":[{"id":"e_4qwtmxx","type":"button","text":"◀ Menu","anchor":"top","align":"left","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"goToScene","params":{"scene":"Menu"}}]},{"id":"e_ug4yyzi","type":"text","text":"Levels","anchor":"top","align":"center","size":"big","color":"#2A3050"},{"id":"e_wxupk6t","type":"text","text":"★ {totalStars} / {maxStars}","anchor":"top","align":"right","color":"#C98A00"},{"id":"e_nem6han","type":"text","text":"Tap a level · earn ★ to open the next","anchor":"bottom","align":"center","size":"small","color":"#4A5375"}],"pausesGame":false},{"id":"sc_c2khw7m","name":"Menu screen","kind":"hud","elements":[{"id":"e_hgnptxt","type":"spacer","anchor":"top"},{"id":"e_mu1ssz4","type":"text","text":"PAINT","anchor":"top","size":"huge","color":"#2A3050"},{"id":"e_td9bp0s","type":"text","text":"GRAB","anchor":"top","size":"huge","color":"#E8385F"},{"id":"e_triy3yc","type":"text","text":"Loop out, come home, the land is yours.","anchor":"top","color":"#4A5375"},{"id":"e_cs3vakj","type":"text","text":"Drag to steer your square","anchor":"bottom","size":"small","color":"#4A5375"},{"id":"e_yxkbyy8","type":"text","text":"Cross a rival's trail to cut them","anchor":"bottom","size":"small","color":"#4A5375"},{"id":"e_caeqrys","type":"text","text":"★ {totalStars} / {maxStars}","anchor":"bottom","size":"small","color":"#4A5375"},{"id":"e_37mvube","type":"spacer","anchor":"bottom"},{"id":"e_m34hjto","type":"button","text":"Play","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Levels"}}]}],"pausesGame":false}],"variables":[{"name":"level","type":"number","value":1,"saved":true},{"name":"progress","type":"string","value":"{}","saved":true},{"name":"totalStars","type":"number","value":0,"saved":false},{"name":"maxStars","type":"number","value":0,"saved":false},{"name":"resultTitle","type":"string","value":"","saved":false},{"name":"resultStars","type":"string","value":"","saved":false},{"name":"resultLine1","type":"string","value":"","saved":false},{"name":"resultLine2","type":"string","value":"","saved":false},{"name":"canNext","type":"boolean","value":false,"saved":false},{"name":"won","type":"boolean","value":false,"saved":false},{"name":"pct","type":"number","value":0,"saved":false},{"name":"pctBar","type":"number","value":0,"saved":false},{"name":"target","type":"number","value":20,"saved":false},{"name":"levelName","type":"string","value":"","saved":false},{"name":"timeText","type":"string","value":"0:00","saved":false},{"name":"kills","type":"number","value":0,"saved":false},{"name":"claims","type":"number","value":0,"saved":false},{"name":"painted","type":"number","value":0,"saved":false},{"name":"steerHint","type":"string","value":"Drag to steer · leave your land, loop back to paint it","saved":false},{"name":"lb1","type":"string","value":"","saved":false},{"name":"lb2","type":"string","value":"","saved":false},{"name":"lb3","type":"string","value":"","saved":false},{"name":"lb4","type":"string","value":"","saved":false}],"assets":[{"id":"a_bfh2ym5","name":"Lock","kind":"image","source":"library","bytes":5742,"meta":{"width":110,"height":128,"url":"library/pack/interface-lock.webp","generated":"higgsfield"},"createdAt":1796690906889,"mime":"image/webp"}],"scripts":[{"id":"scr_okoej7k","name":"Paint arena","from":"developer","lang":"js","source":"// Paint arena: moves you and the rivals over the Board grid, lays trails, claims what a trail closes\n// in (claimEnclosed), cuts whoever's trail gets crossed, runs the rivals' plans and the leaderboard.\nconst P = {\"n\":48,\"cs\":0.45,\"speed\":7,\"turn\":460,\"botTurn\":330,\"home\":3,\"botHome\":2,\"grace\":3,\"respawn\":2.5,\"stick\":70,\"calm\":6,\"hunt\":3,\"stalk\":0.8};\nconst LEVELS = [{\"bots\":2,\"target\":20,\"aggr\":0,\"speed\":0.85,\"par\":45},{\"bots\":3,\"target\":24,\"aggr\":0.1,\"speed\":0.86,\"par\":55},{\"bots\":3,\"target\":28,\"aggr\":0.15,\"speed\":0.87,\"par\":60},{\"bots\":4,\"target\":32,\"aggr\":0.2,\"speed\":0.88,\"par\":70},{\"bots\":4,\"target\":36,\"aggr\":0.25,\"speed\":0.9,\"par\":80},{\"bots\":5,\"target\":40,\"aggr\":0.3,\"speed\":0.91,\"par\":90},{\"bots\":5,\"target\":45,\"aggr\":0.35,\"speed\":0.92,\"par\":100},{\"bots\":6,\"target\":50,\"aggr\":0.4,\"speed\":0.94,\"par\":115}];\nconst UNITS = [{\"name\":\"You\",\"land\":\"#FF6B8B\",\"body\":\"#E8385F\",\"trail\":\"#FF6B8B99\"},{\"name\":\"Pip\",\"land\":\"#4D9BFF\",\"body\":\"#2C6FD6\",\"trail\":\"#4D9BFF99\"},{\"name\":\"Zola\",\"land\":\"#FFC93C\",\"body\":\"#DDA000\",\"trail\":\"#FFC93C99\"},{\"name\":\"Bix\",\"land\":\"#34D17E\",\"body\":\"#1FA35C\",\"trail\":\"#34D17E99\"},{\"name\":\"Mango\",\"land\":\"#B467FF\",\"body\":\"#8A3FDB\",\"trail\":\"#B467FF99\"},{\"name\":\"Kiko\",\"land\":\"#FF9447\",\"body\":\"#E06A1A\",\"trail\":\"#FF944799\"},{\"name\":\"Rue\",\"land\":\"#2CCFE8\",\"body\":\"#119CB5\",\"trail\":\"#2CCFE899\"}];\nfunction rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }\nfunction readProgress(game) {\n  let d = null;\n  try { d = JSON.parse(String(game.get(\"progress\") || \"{}\")); } catch (e) { d = null; }\n  if (!d || typeof d !== \"object\") d = {};\n  d.s = Array.isArray(d.s) ? d.s : []; d.b = Array.isArray(d.b) ? d.b : []; d.v = Array.isArray(d.v) ? d.v : [];\n  return d;\n}\nfunction recordLevel(game, level, stars, value, line, lowerIsBetter) {\n  const d = readProgress(game);\n  while (d.s.length < level) { d.s.push(0); d.b.push(\"\"); d.v.push(null); }\n  const old = d.v[level - 1];\n  const better = stars > 0 && (old === null || old === undefined || (lowerIsBetter ? value < old : value > old));\n  if (stars > (Number(d.s[level - 1]) || 0)) d.s[level - 1] = stars;\n  if (better) { d.v[level - 1] = value; d.b[level - 1] = line; }\n  game.set(\"progress\", JSON.stringify(d));\n  return better;\n}\nfunction starLine(n) { return [\"☆☆☆\", \"★☆☆\", \"★★☆\", \"★★★\"][Math.max(0, Math.min(3, n))]; }\n\nconst N = P.n, CS = P.cs, X0 = -N * CS / 2, TAU = Math.PI * 2;\nconst SPOTS = [[24, 24], [10, 10], [38, 38], [38, 10], [10, 38], [24, 8], [24, 40]];\nconst FEED_LEVELS = 3;\nfunction wx(x) { return X0 + x * CS; }\nfunction wrapA(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }\nfunction clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }\n\n// ---- the board ----\nfunction landOf(st, id) { return st.counts ? st.counts[id] || 0 : 0; }\nfunction recount(st, game) {\n  st.counts = st.board.cellCounts();\n  const total = N * N;\n  for (const u of st.units) u.land = st.counts[u.id] || 0;\n  st.pct = st.me.land / total * 100;\n  game.set(\"pct\", Math.floor(st.pct * 10) / 10);\n  game.set(\"painted\", Math.floor(st.pct));\n  game.set(\"pctBar\", Math.min(100, Math.round(st.pct / st.L.target * 100)));\n  const ranked = st.units.filter((u) => u.alive || u === st.me).sort((a, b) => b.land - a.land);\n  for (let i = 0; i < 4; i++) {\n    const u = ranked[i];\n    game.set(\"lb\" + (i + 1), u ? (i + 1) + \". \" + u.name + \"  \" + (u.land / total * 100).toFixed(1) + \"%\" : \"\");\n  }\n  st.rank = ranked.indexOf(st.me) + 1;\n}\n\n// ---- units ----\nfunction makeUnit(st, game, i) {\n  const look = UNITS[i];\n  const u = { id: i + 1, name: look.name, look, bot: i > 0, alive: true, x: 0, y: 0, c: -1, r: -1, ang: 0, want: 0,\n    speed: P.speed * (i > 0 ? st.L.speed : 1), out: false, trail: [], land: 0, lastLand: [0, 0], pulse: 0, respawn: 0,\n    brain: { phase: \"home\", dist: 0, d0: 0, side: 1, legOut: 4, legSide: 4, think: 0, mean: false, chase: null, timer: 0, blocks: 0 } };\n  if (i === 0) { u.a = game.find(\"Player\"); u.tag = game.find(\"Player name\"); }\n  else {\n    u.a = game.spawn(\"Rival\", [0, 0, 0.2]);\n    u.tag = game.spawn(\"Rival name\", [0, 0, 0.4]);\n    if (u.a) u.a.setColor(look.body);\n    if (u.tag) { u.tag.setText(look.name); u.tag.setColor(look.body); }\n  }\n  return u;\n}\nfunction placeHome(st, u, cx, cy, rad) {\n  st.board.fillCells(cx - rad, cy - rad, cx + rad, cy + rad, u.id);\n  u.x = cx + 0.5; u.y = cy + 0.5; u.c = cx; u.r = cy;\n  u.lastLand = [u.x, u.y];\n  u.ang = u.want = Math.atan2(N / 2 - cy, N / 2 - cx + 0.01);\n  u.out = false; u.trail = [];\n  u.brain.phase = \"home\"; u.brain.think = 0.6 + st.R() * 0.8;\n}\nfunction alive(st, id) { const u = st.byId[id]; return !!u && u.alive; }\n\nfunction kill(st, game, u, how, by) {\n  if (!u.alive || st.over) return;\n  u.alive = false;\n  // The trail melts away: each cell goes back to what it was (if its owner is still about).\n  for (let k = u.trail.length - 1; k >= 0; k--) {\n    const t = u.trail[k];\n    if (st.board.getCell(t.c, t.r) === u.id + 8) st.board.setCell(t.c, t.r, t.prev >= 1 && t.prev <= 7 && !alive(st, t.prev) ? 0 : t.prev);\n  }\n  st.board.replaceCells(u.id + 8, 0);\n  u.trail = []; u.out = false;\n  const p = [wx(u.x), wx(u.y), 0.5];\n  game.burst(p, { color: u.look.land, color2: \"#FFFFFF\", count: 34, speed: 5, shape: \"square\" });\n  if (u.bot) {\n    st.board.replaceCells(u.id, 0);\n    if (u.a) u.a.hide();\n    if (u.tag) u.tag.hide();\n    u.respawn = P.respawn + st.R() * 2;\n    if (by === st.me) {\n      st.kills++; game.set(\"kills\", st.kills);\n      game.popText(how === \"boxed\" ? \"BOXED IN!\" : \"CUT!\", [p[0], p[1] + 0.9, 1], { color: \"#FFFFFF\", size: 0.8 });\n      game.sound(\"smash\", 0.8); game.shake(0.25, 0.25); game.vibrate(60);\n    } else game.sound(\"pop\", 0.4);\n    recount(st, game);\n  } else lose(st, game, how, by);\n}\n\nfunction respawn(st, game, u) {\n  for (let k = 0; k < 40; k++) {\n    const cx = 4 + Math.floor(st.R() * (N - 8)), cy = 4 + Math.floor(st.R() * (N - 8));\n    if (Math.hypot(cx - st.me.x, cy - st.me.y) < 9) continue;\n    let free = true;\n    for (let r = cy - P.botHome; r <= cy + P.botHome && free; r++) for (let c = cx - P.botHome; c <= cx + P.botHome; c++) if (st.board.getCell(c, r) !== 0) { free = false; break; }\n    if (!free) continue;\n    u.alive = true;\n    placeHome(st, u, cx, cy, P.botHome);\n    if (u.a) u.a.show();\n    if (u.tag) u.tag.show();\n    u.pulse = 1;\n    recount(st, game);\n    return;\n  }\n  u.respawn = 1;\n}\n\n/** Back on your own land with a trail out: the trail and whatever it closes in become yours. */\nfunction claim(st, game, u) {\n  const before = u.land;\n  const res = st.board.claimEnclosed(u.id, u.id + 8);\n  u.out = false; u.trail = [];\n  // Rivals whose trails were swallowed are boxed in.\n  for (const k in res.from) {\n    const v = Number(k);\n    if (v > 8) { const o = st.byId[v - 8]; if (o && o !== u && o.alive) kill(st, game, o, \"boxed\", u); }\n  }\n  recount(st, game);\n  if (st.over) return;\n  for (const o of st.units) if (o !== u && o.alive && o.land === 0 && !o.out) kill(st, game, o, \"wiped\", u);\n  if (st.over) return;\n  const gain = (u.land - before) / (N * N) * 100;\n  u.pulse = 1;\n  if (u === st.me) {\n    st.claims++; game.set(\"claims\", st.claims);\n    const big = gain >= 3;\n    game.popText(\"+\" + gain.toFixed(1) + \"%\", [wx(u.x), wx(u.y) + 0.9, 1], { color: big ? \"#FFD23C\" : \"#FFFFFF\", size: big ? 0.9 : 0.6 });\n    game.sound(big ? \"coin\" : \"point\", big ? 0.8 : 0.5);\n    game.burst([wx(u.x), wx(u.y), 0.5], { color: u.look.land, color2: \"#FFFFFF\", count: big ? 30 : 14, speed: big ? 5 : 3, shape: \"star\" });\n    if (big) { game.shake(0.12, 0.2); game.vibrate(20); }\n    if (st.pct >= st.L.target) win(st, game);\n  }\n}\n\n/** Steps a unit into a cell. */\nfunction enter(st, game, u, c, r) {\n  u.c = c; u.r = r;\n  const v = st.board.getCell(c, r);\n  if (v === u.id) { u.lastLand = [c + 0.5, r + 0.5]; if (u.out) claim(st, game, u); return; }\n  if (v === u.id + 8) {\n    let k = u.trail.length - 1;\n    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;\n    if (k >= u.trail.length - P.grace) return;          // just turned round on it: forgiven\n    kill(st, game, u, \"self\", null);\n    return;\n  }\n  if (v > 8) {\n    const vic = st.byId[v - 8];\n    if (vic && vic.alive) { kill(st, game, vic, \"cut\", u); if (st.over || !u.alive) return; enter(st, game, u, c, r); return; }\n  }\n  if (!u.out) { u.out = true; u.brain.phase = u.brain.chase ? \"chase\" : \"out\"; u.brain.dist = 0; }\n  u.trail.push({ c, r, prev: v < 0 || v > 8 ? 0 : v });\n  st.board.setCell(c, r, u.id + 8);\n}\n\n/** Would a rival step here? (Polite ones go round other trails; nobody wants their own.) */\nfunction mayEnter(st, u, c, r) {\n  const v = st.board.getCell(c, r);\n  if (v === u.id + 8) {\n    let k = u.trail.length - 1;\n    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;\n    return k >= u.trail.length - P.grace;\n  }\n  if (v > 8) return u.brain.mean && st.byId[v - 8] === u.brain.prey;   // hunters cut only their prey\n  return true;\n}\n\nfunction move(st, game, u, dt) {\n  const rate = (u.bot ? P.botTurn : P.turn) * Math.PI / 180 * dt;\n  const d = wrapA(u.want - u.ang);\n  u.ang = wrapA(u.ang + clamp(d, -rate, rate));\n  // A hunter first stalks (slow, its \"!\" showing), then goes at a touch under full speed.\n  const sp = u.speed * dt * (u.bot && u.brain.phase === \"chase\" ? (u.brain.timer > P.hunt - P.stalk ? 0.35 : 0.9) : 1);\n  let nx = u.x + Math.cos(u.ang) * sp, ny = u.y + Math.sin(u.ang) * sp;\n  const hitWall = nx < 0.5 || ny < 0.5 || nx > N - 0.5 || ny > N - 0.5;\n  nx = clamp(nx, 0.5, N - 0.5); ny = clamp(ny, 0.5, N - 0.5);\n  if (hitWall && u.bot) u.brain.wall = true;\n  const c = Math.floor(nx), r = Math.floor(ny);\n  if (u.bot && (c !== u.c || r !== u.r) && (!mayEnter(st, u, c, r) || (c !== u.c && r !== u.r && !mayEnter(st, u, c, u.r)))) {\n    // Turn away instead. Boxed in by its own trail for good, it goes anyway; never into another's.\n    u.brain.blocks++;\n    if (u.brain.blocks < 6 || st.board.getCell(c, r) !== u.id + 8) {\n      u.ang = wrapA(u.ang + (u.brain.blocks < 6 ? u.brain.side * Math.PI / 2 : st.R() * TAU)); u.want = u.ang;\n      if (u.out) { u.brain.phase = \"home\"; u.brain.chase = null; }\n      return;\n    }\n  }\n  u.brain.blocks = 0;\n  u.x = nx; u.y = ny;\n  if (c === u.c && r === u.r) return;\n  if (c !== u.c && r !== u.r) { enter(st, game, u, c, u.r); if (!u.alive || st.over) return; }\n  enter(st, game, u, c, r);\n}\n\n// ---- the rivals' plans: out, sideways, back, home (and now and then a hunt) ----\n/**\n * The way home: the shortest walk over the cells (never onto the unit's own trail, and keeping off\n * the cells right beside it where it can) to the nearest cell of its land. Returns the point to\n * steer for, a couple of cells along that walk.\n */\nfunction homeTarget(st, u) {\n  const B = st.board, own = u.id, trail = u.id + 8, total = N * N;\n  if (!st.dist) { st.dist = new Int32Array(total); st.prev = new Int32Array(total); }\n  const dist = st.dist, prev = st.prev;\n  dist.fill(1e9);\n  const start = clamp(u.r, 0, N - 1) * N + clamp(u.c, 0, N - 1);\n  const nearTrail = (c, r) => {\n    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && B.getCell(c + dc, r + dr) === trail) return true;\n    return false;\n  };\n  const buckets = [[start]];\n  dist[start] = 0; prev[start] = -1;\n  let goal = -1;\n  for (let d = 0; d < buckets.length && goal < 0; d++) {\n    const list = buckets[d];\n    if (!list) continue;\n    for (const i of list) {\n      if (dist[i] !== d) continue;\n      const c = i % N, r = (i - c) / N;\n      if (i !== start && B.getCell(c, r) === own) { goal = i; break; }\n      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {\n        const nc = c + dc, nr = r + dr;\n        if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;\n        const v = B.getCell(nc, nr);\n        if (v === trail) continue;\n        const nd = d + 1 + (v !== own && nearTrail(nc, nr) ? 3 : 0);\n        const j = nr * N + nc;\n        if (nd < dist[j]) { dist[j] = nd; prev[j] = i; (buckets[nd] = buckets[nd] || []).push(j); }\n      }\n    }\n  }\n  if (goal < 0) return u.lastLand;\n  const path = [];\n  for (let i = goal; i !== start && i >= 0; i = prev[i]) path.push(i);\n  path.reverse();\n  const k = path[Math.min(path.length - 1, 1)];\n  return [k % N + 0.5, Math.floor(k / N) + 0.5];\n}\nfunction room(x, y, m) { return x > m && y > m && x < N - m && y < N - m; }\nfunction think(st, game, u, dt) {\n  const b = u.brain, L = st.L;\n  b.think -= dt;\n  const spd = u.speed * dt;\n  b.dist += spd;\n  if (b.phase === \"chase\") {\n    if ((b.timer -= dt) <= 0 || !b.chase || (b.prey && !b.prey.out)) { b.phase = u.out ? \"home\" : \"idle\"; b.chase = null; b.mean = false; b.prey = null; }\n    else { u.want = Math.atan2(b.chase[1] + 0.5 - u.y, b.chase[0] + 0.5 - u.x); return; }\n  }\n  if (!u.out) {\n    if (b.phase !== \"leave\") {\n      // Pick a way out with room for the whole loop.\n      for (let k = 0; k < 12; k++) {\n        const a = Math.floor(st.R() * 8) * Math.PI / 4 + (st.R() - 0.5) * 0.4;\n        const lo = 3 + st.R() * 4 + L.aggr * 3 + Math.min(4, u.land / 120), ls = 3 + st.R() * 5 + Math.min(4, u.land / 150);\n        const side = st.R() < 0.5 ? 1 : -1;\n        const ax = u.x + Math.cos(a) * (lo + 3), ay = u.y + Math.sin(a) * (lo + 3);\n        const bx = ax + Math.cos(a + side * Math.PI / 2) * ls, by = ay + Math.sin(a + side * Math.PI / 2) * ls;\n        if (room(ax, ay, 1.5) && room(bx, by, 1.5) || k === 11) { b.d0 = a; b.legOut = lo; b.legSide = ls; b.side = side; break; }\n      }\n      b.phase = \"leave\"; b.mean = false; b.chase = null;\n    }\n    u.want = b.d0;\n  } else {\n    const ahead = !room(u.x + Math.cos(u.ang) * 2, u.y + Math.sin(u.ang) * 2, 1);\n    if (b.phase === \"leave\" || b.phase === \"idle\") { b.phase = \"out\"; b.dist = 0; }\n    if (b.phase === \"out\" && (b.dist >= b.legOut || ahead || b.wall)) { b.phase = \"side\"; b.dist = 0; }\n    else if (b.phase === \"side\" && (b.dist >= b.legSide || ahead || b.wall)) { b.phase = \"back\"; b.dist = 0; }\n    else if (b.phase === \"back\" && (b.dist >= b.legOut + 1.5 || ahead || b.wall)) { b.phase = \"home\"; b.dist = 0; }\n    b.wall = false;\n    // Danger: someone close to a long trail sends it home.\n    if (u.trail.length > 6) {\n      for (const o of st.units) if (o !== u && o.alive && Math.hypot(o.x - u.x, o.y - u.y) < 3 + (1 - L.aggr) * 2) { b.phase = \"home\"; break; }\n    }\n    if (b.phase !== b.was) { b.homeT = 0; b.was = b.phase; }\n    if (b.phase === \"home\" && (b.homeT = (b.homeT || 0) - dt) <= 0) { b.homeT = 0.1; b.home = homeTarget(st, u); }\n    if (b.phase === \"out\") u.want = b.d0;\n    else if (b.phase === \"side\") u.want = b.d0 + b.side * Math.PI / 2;\n    else if (b.phase === \"back\") u.want = b.d0 + Math.PI;\n    else { const h = b.home || u.lastLand; u.want = Math.atan2(h[1] - u.y, h[0] - u.x); }\n  }\n  // Now and then a bold rival hunts a trail nearby (yours most of all).\n  if (b.think <= 0) {\n    b.think = 0.45;\n    if (L.aggr > 0 && st.t > P.calm && b.phase !== \"chase\" && st.R() < L.aggr * 0.35) {\n      const reach = 3 + L.aggr * 4;\n      let best = null, bd = reach, prey = null;\n      for (const o of st.units) {\n        if (o === u || !o.alive || !o.trail.length) continue;\n        const w = o === st.me ? 1 : 0.6;\n        for (let k = 0; k < o.trail.length; k += 2) {\n          const t = o.trail[k], dd = Math.hypot(t.c + 0.5 - u.x, t.r + 0.5 - u.y) / w;\n          if (dd < bd) { bd = dd; best = [t.c, t.r]; prey = o; }\n        }\n      }\n      if (best) {\n        b.phase = \"chase\"; b.chase = best; b.timer = P.hunt; b.mean = true; b.prey = prey;\n        // A hunter shows itself: a \"!\" over its head and a whistle when it is after you.\n        if (prey === st.me) { game.popText(\"!\", [wx(u.x), wx(u.y) + 0.8, 1], { color: u.look.body, size: 0.9, life: 0.8 }); game.sound(\"whistle\", 0.35); u.pulse = 1; }\n      }\n    }\n  }\n}\n\n// ---- the feed's preview card plays itself ----\n// It loops out the most open way, sideways, back and home (home early when a rival comes near or\n// shows its \"!\"), the way a careful player paints.\nfunction demoStep(st) {\n  const me = st.me, B = st.board;\n  const d = st.demoPlan || (st.demoPlan = { phase: \"home\", d0: 0, side: 1, dist: 0, last: [me.x, me.y], home: null, k: 0 });\n  const own = (x, y) => B.getCell(Math.floor(x), Math.floor(y)) === me.id;\n  d.dist += Math.hypot(me.x - d.last[0], me.y - d.last[1]);\n  d.last = [me.x, me.y];\n  if (!me.out) {\n    if (d.phase !== \"leave\") {\n      // The way out with the most unpainted floor ahead.\n      let best = -1;\n      for (let k = 0; k < 16; k++) {\n        const a = k * Math.PI / 8;\n        let free = 0;\n        for (let s = 1; s <= 14; s++) {\n          const x = me.x + Math.cos(a) * s, y = me.y + Math.sin(a) * s;\n          if (!room(x, y, 1.5)) { if (s === 1) free = -1; break; }\n          if (!own(x, y)) free += B.getCell(Math.floor(x), Math.floor(y)) === 0 ? 1 : 0.3;\n        }\n        if (free > best) { best = free; d.d0 = a; }\n      }\n      d.side = room(me.x + Math.cos(d.d0 + Math.PI / 2) * 8, me.y + Math.sin(d.d0 + Math.PI / 2) * 8, 2) ? 1 : -1;\n      d.phase = \"leave\";\n    }\n    me.want = d.d0; d.home = null;\n    return;\n  }\n  const near = st.units.some((o) => o !== me && o.alive && (Math.hypot(o.x - me.x, o.y - me.y) < 6\n    || (o.brain.phase === \"chase\" && o.brain.prey === me)\n    || me.trail.some((t, k) => k % 2 === 0 && Math.hypot(o.x - t.c - 0.5, o.y - t.r - 0.5) < 5)));\n  const leg = 6 + Math.min(4, st.pct / 6);\n  if (d.phase === \"leave\") { d.phase = \"out\"; d.dist = 0; }\n  const ahead = !room(me.x + Math.cos(me.ang) * 2, me.y + Math.sin(me.ang) * 2, 1);\n  if (d.phase === \"out\" && (d.dist >= leg || ahead)) { d.phase = \"side\"; d.dist = 0; }\n  else if (d.phase === \"side\" && (d.dist >= leg || ahead)) { d.phase = \"back\"; d.dist = 0; }\n  else if (d.phase === \"back\" && (d.dist >= leg + 2 || ahead)) d.phase = \"home\";\n  if (near) d.phase = \"home\";\n  if (d.phase === \"out\") me.want = d.d0;\n  else if (d.phase === \"side\") me.want = d.d0 + d.side * Math.PI / 2;\n  else if (d.phase === \"back\") me.want = d.d0 + Math.PI;\n  else {\n    if (d.k++ % 5 === 0 || !d.home) d.home = homeTarget(st, me);\n    me.want = Math.atan2(d.home[1] - me.y, d.home[0] - me.x);\n  }\n}\n\n// ---- winning and losing ----\nfunction stars(st) { const par = st.L.par; return st.t <= par ? 3 : st.t <= par * 1.6 ? 2 : 1; }\nfunction win(st, game) {\n  if (st.over) return;\n  st.over = true; st.won = true;\n  const s = stars(st), secs = Math.round(st.t);\n  const best = recordLevel(game, st.level, s, secs, secs + \" s\", true);\n  game.set(\"won\", true);\n  game.set(\"resultTitle\", s === 3 ? \"Painted it!\" : \"Level \" + st.level + \" clear!\");\n  game.set(\"resultStars\", starLine(s));\n  game.set(\"resultLine1\", st.pct.toFixed(1) + \"% in \" + secs + \" s\" + (best ? \" · new best!\" : \"\"));\n  game.set(\"resultLine2\", st.kills + \" rivals cut · ★★★ under \" + st.L.par + \" s\");\n  // A game feed's run is the first FEED_LEVELS levels (settings.feed.results goes on while canNext).\n  game.set(\"canNext\", st.level < (game.feed.mode ? FEED_LEVELS : LEVELS.length));\n  game.sound(\"cheer\", 0.9); game.wait(0.25, () => game.sound(\"clear\", 0.8));\n  game.flash(\"#FFFFFF\", 0.2);\n  const p = [wx(st.me.x), wx(st.me.y), 1];\n  for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([p[0] + game.random(-2, 2), p[1] + game.random(-2, 2), 1], { color: game.pick([\"#FFD23C\", st.me.look.land, \"#FFFFFF\"]), color2: \"#FFFFFF\", count: 26, speed: 6, shape: \"star\" }));\n  game.popText(\"LEVEL CLEAR\", [p[0], p[1] + 1.5, 1], { color: \"#FFD23C\", size: 1, life: 1.5 });\n  game.wait(1.6, () => game.showScreen(\"Results\"));\n}\nfunction lose(st, game, how, by) {\n  if (st.over) return;\n  st.over = true; st.won = false; st.how = how; st.by = by ? by.name : \"\";\n  const words = { cut: \"Cut off!\", self: \"Tripped on your trail!\", boxed: \"Boxed in!\", wiped: \"Land lost!\" };\n  game.set(\"won\", false);\n  game.set(\"resultTitle\", words[how] || \"Out!\");\n  game.set(\"resultStars\", starLine(0));\n  game.set(\"resultLine1\", st.pct.toFixed(1) + \"% of \" + st.L.target + \"%\");\n  game.set(\"resultLine2\", how === \"self\" ? \"Your own trail is a wall too: loop wide, come home\"\n    : (st.by ? st.by + \" got you · \" : \"\") + \"watch for the \\\"!\\\" and head home\");\n  game.set(\"canNext\", false);\n  game.sound(\"over\", 0.9); game.shake(0.35, 0.4); game.flash(\"#FF2D4A\", 0.3); game.vibrate(150);\n  if (st.me.a) game.tween(st.me.a, { scale: 0.01 }, 0.4, { ease: \"in\" });\n  game.slowMotion(0.4, 0.8);\n  game.wait(1.2, () => game.showScreen(\"Results\"));\n}\n\nbehaviour(\"Paint arena\", {\n  settings: { level: 0 },\n  start(me, game) {\n    const st = this;\n    const level = clamp(Math.floor(Number(st.level || game.get(\"level\") || 1)), 1, LEVELS.length);\n    st.level = level; st.L = LEVELS[level - 1];\n    st.R = rng(level * 4243 + 99);\n    st.board = game.find(\"Board\");\n    st.t = 0; st.over = false; st.won = false; st.kills = 0; st.claims = 0; st.pct = 0; st.rank = 1;\n    st.stick = null; st.demoPlan = null;\n    st.core = { homeTarget: (u) => homeTarget(st, u) };\n    // In a game feed an upward drag is the feed's swipe: there a tap points the square.\n    if (game.feed.mode) game.set(\"steerHint\", \"Tap where to go · leave your land, loop back to paint it\");\n    // The checkered floor.\n    const floor = game.find(\"Floor\");\n    if (floor && floor.setCell) for (let r = 0; r < N / 2; r++) for (let c = 0; c < N / 2; c++) if ((c + r) % 2) floor.setCell(c, r, 1);\n    st.board.clearGrid(0);\n    st.units = []; st.byId = {};\n    for (let i = 0; i <= st.L.bots; i++) { const u = makeUnit(st, game, i); st.units.push(u); st.byId[u.id] = u; }\n    st.me = st.units[0];\n    for (const [i, u] of st.units.entries()) {\n      const s = SPOTS[i], j = i ? Math.floor(st.R() * 5) - 2 : 0;\n      placeHome(st, u, s[0] + j, s[1] - j, i ? P.botHome : P.home);\n    }\n    st.me.ang = st.me.want = Math.PI / 2;\n    recount(st, game);\n    game.set(\"level\", level); game.set(\"levelName\", \"Level \" + level); game.set(\"target\", st.L.target);\n    game.set(\"won\", false); game.set(\"canNext\", false); game.set(\"kills\", 0); game.set(\"claims\", 0); game.set(\"timeText\", \"0:00\");\n    game.popText(\"PAINT \" + st.L.target + \"%\", [wx(st.me.x), wx(st.me.y) + 1.6, 1], { color: \"#FFFFFF\", size: 0.8, life: 1.4 });\n    game.sound(\"whoosh\", 0.5);\n    draw(st, game, 0);\n  },\n  update(me, game, dt) {\n    const st = this;\n    dt = Math.min(dt, 0.05);\n    if (!st.over) {\n      st.t += dt;\n      const sec = Math.floor(st.t);\n      if (sec !== st.shown) { st.shown = sec; game.set(\"timeText\", Math.floor(sec / 60) + \":\" + String(sec % 60).padStart(2, \"0\")); }\n      if (game.feed.mode === \"preview\") demoStep(st);\n      for (const u of st.units) {\n        if (st.over) break;\n        if (!u.alive) { if (u.bot && (u.respawn -= dt) <= 0) respawn(st, game, u); continue; }\n        if (u.bot) think(st, game, u, dt);\n        move(st, game, u, dt);\n      }\n    }\n    draw(st, game, dt);\n  },\n  on: {\n    pointerDown(me, game, p) { if (game.feed.mode !== \"preview\") this.stick = { x: p.x, y: p.y, moved: false }; },\n    pointerMove(me, game, p) {\n      const s = this.stick;\n      if (!s || this.over) return;\n      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);\n      if (d < 10) return;\n      s.moved = true;\n      this.me.want = Math.atan2(-dy, dx);\n      // A floating stick: the centre follows the finger, so turning back is quick.\n      if (d > P.stick) { s.x = p.x - dx / d * P.stick; s.y = p.y - dy / d * P.stick; }\n    },\n    pointerUp(me, game, p) {\n      const s = this.stick;\n      this.stick = null;\n      // In a game feed a tap points the square at that spot (a cancelled release is the feed's swipe: nothing).\n      if (game.feed.mode === \"play\" && s && !s.moved && p && !p.cancelled && p.world && !this.over) this.me.want = Math.atan2(p.world[1] - wx(this.me.y), p.world[0] - wx(this.me.x));\n    },\n    keyDown(me, game, key) {\n      if (game.feed.mode === \"preview\") return;\n      const a = { ArrowRight: 0, d: 0, ArrowUp: 90, w: 90, ArrowLeft: 180, a: 180, ArrowDown: -90, s: -90 }[key];\n      if (a !== undefined && !this.over) this.me.want = a * Math.PI / 180;\n    },\n  },\n});\n\n/** The squares, their name tags and the camera following you. */\nfunction draw(st, game, dt) {\n  for (const u of st.units) {\n    if (!u.alive) continue;\n    u.pulse = Math.max(0, u.pulse - dt * 3);\n    const s = 1 + u.pulse * 0.35, x = wx(u.x), y = wx(u.y);\n    if (u.a && !(st.over && u === st.me && !st.won)) { u.a.setPosition(x, y, 0.2); u.a.setRotation(0, 0, u.ang * 180 / Math.PI - 90); u.a.setScale(s, s, 1); }\n    if (u.tag) u.tag.setPosition(x, y + 0.62, 0.4);\n  }\n  const cam = game.camera;\n  if (cam) {\n    const tx = wx(st.me.x), ty = wx(st.me.y) + 0.8;\n    st.cx = st.cx === undefined ? tx : st.cx + (tx - st.cx) * Math.min(1, dt * 6);\n    st.cy = st.cy === undefined ? ty : st.cy + (ty - st.cy) * Math.min(1, dt * 6);\n    cam.setPosition(st.cx, st.cy, 10);\n  }\n}\n","settings":[{"key":"level","label":"Play this level (0 = the chosen one)","value":0,"min":0,"max":8,"step":1}],"createdAt":1796690906889,"updatedAt":1796690906889,"steps":["Give you and each rival a patch of land on the Board (a Paint grid: value = owner, owner + 8 = their trail).","Drag to steer (a floating stick); everyone keeps moving. Off your land you leave a trail.","Back on your land: claimEnclosed turns the trail and everything it closes in into your land.","Cross a rival's trail and they are cut (their land goes, they come back later). A rival on your trail, or you on your own, ends the round.","Rivals loop out and back; on later levels they hunt nearby trails. Paint the target share to clear the level; faster, more stars."]},{"id":"scr_ojpsqtm","name":"Level picker","from":"developer","lang":"js","source":"// Level picker: colours the level tiles from the saved progress (stars, best line, locks) and\n// starts the level you tap. Tiles are ordinary objects named \"Level 1\", \"Level 2\"... with\n// \"Level N stars\", \"Level N info\" and \"Level N lock\" attached under them.\nbehaviour(\"Level picker\", {\n  settings: { count: 12, playScene: \"Play\", tileColor: \"#FF5C8A\", doneColor: \"#FF8FB1\", lockedColor: \"#4A3B57\", perfectColor: \"#FFC93C\" },\n  start(me, game) {\n    let d = null;\n    try { d = JSON.parse(String(game.get(\"progress\") || \"{}\")); } catch (e) { d = null; }\n    const stars = (d && Array.isArray(d.s)) ? d.s : [], best = (d && Array.isArray(d.b)) ? d.b : [];\n    // Open: the first level, and every level after one with at least a star.\n    let open = 1;\n    while (open < this.count && Number(stars[open - 1] || 0) > 0) open++;\n    this.open = open; this.t = 0; this.busy = false;\n    let total = 0;\n    for (let i = 1; i <= this.count; i++) {\n      const s = Math.max(0, Math.min(3, Number(stars[i - 1] || 0)));\n      total += s;\n      const tile = game.find(\"Level \" + i);\n      if (!tile) continue;\n      const locked = i > open;\n      tile.setColor(locked ? this.lockedColor : s >= 3 ? this.perfectColor : s > 0 ? this.doneColor : this.tileColor);\n      const st = game.find(\"Level \" + i + \" stars\");\n      if (st) st.setText(locked ? \"\" : [\"☆☆☆\", \"★☆☆\", \"★★☆\", \"★★★\"][s]);\n      const info = game.find(\"Level \" + i + \" info\");\n      if (info) info.setText(locked ? \"\" : (best[i - 1] || (i === open ? \"Play!\" : \"\")));\n      const lock = game.find(\"Level \" + i + \" lock\");\n      if (lock) { if (locked) lock.show(); else lock.hide(); }\n      // Tiles pop in one after another.\n      const s0 = tile.scale;\n      tile.setScale(0.01, 0.01, 1);\n      game.wait(0.04 * i, () => game.tween(tile, { scale: s0 }, 0.35, { ease: \"back\" }));\n    }\n    game.set(\"totalStars\", total);\n    game.set(\"maxStars\", this.count * 3);\n    if (this.open > 1 && game.get(\"level\") !== undefined) game.set(\"level\", Math.min(this.open, Math.max(1, Number(game.get(\"level\") || 1))));\n  },\n  update(me, game, dt) {\n    // The next level to play nods now and then.\n    this.t += dt;\n    if (this.t > 1.6) {\n      this.t = 0;\n      const tile = game.find(\"Level \" + this.open);\n      if (tile && !this.busy) { const s = tile.scale; game.tween(tile, { scale: [s[0] * 1.07, s[1] * 1.07, 1] }, 0.12, { then: () => game.tween(tile, { scale: s }, 0.3, { ease: \"back\" }) }); }\n    }\n  },\n  on: {\n    tapAnywhere(me, game, tapped) {\n      if (!tapped || this.busy) return;\n      const m = /^Level (\\d+)/.exec(tapped.name);\n      if (!m) return;\n      const i = Number(m[1]);\n      const tile = game.find(\"Level \" + i);\n      if (!tile) return;\n      if (i > this.open) {\n        tile.flash(\"#FFFFFF\", 0.12);\n        game.sound(\"fail\", 0.4);\n        game.popText(\"Locked\", tile.position, { color: \"#FFFFFF\", size: 0.5 });\n        game.vibrate(20);\n        return;\n      }\n      this.busy = true;\n      game.set(\"level\", i);\n      game.sound(\"select\", 0.7);\n      game.vibrate(12);\n      tile.flash(\"#FFFFFF\", 0.15);\n      game.burst(tile.position, { color: this.perfectColor, color2: \"#FFFFFF\", count: 24, speed: 3, shape: \"star\" });\n      const s = tile.scale;\n      game.tween(tile, { scale: [s[0] * 1.15, s[1] * 1.15, 1] }, 0.12, { ease: \"out\" });\n      game.wait(0.28, () => game.goToScene(this.playScene));\n    },\n  },\n});\n","settings":[{"key":"count","label":"Levels","value":8,"min":1,"max":40,"step":1}],"createdAt":1796690906889,"updatedAt":1796690906889,"steps":["Colour each level tile from the saved progress: stars, best time, lock.","Tap an open level to play it."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"candy","primary":"#E8385F","accent":"#FFD23C","text":"#FFFFFF","panel":"rgba(32,36,64,0.9)"},"feed":{"play":{"scene":"Play","set":{"level":1}},"preview":{"scene":"Play","set":{"level":1},"autoplay":"none"},"results":{"screens":["Results"],"next":"canNext","level":"level","addUp":true},"score":"painted","verticalInput":true,"length":"medium","moods":["quick-reflex","brainy"],"category":"timing","palette":["#B9C3DB","#EEF2F8","#E8385F","#4D9BFF","#FFD23C","#2A3050"]}},"createdAt":1796690906889,"updatedAt":1796690906889,"example":"paintgrab"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{"a_bfh2ym5":"assets/a_bfh2ym5.webp"}};
window.__MMINER_SCRIPTS__ = {
"scr_okoej7k": function (behaviour, libs) {"use strict";
// Paint arena: moves you and the rivals over the Board grid, lays trails, claims what a trail closes
// in (claimEnclosed), cuts whoever's trail gets crossed, runs the rivals' plans and the leaderboard.
const P = {"n":48,"cs":0.45,"speed":7,"turn":460,"botTurn":330,"home":3,"botHome":2,"grace":3,"respawn":2.5,"stick":70,"calm":6,"hunt":3,"stalk":0.8};
const LEVELS = [{"bots":2,"target":20,"aggr":0,"speed":0.85,"par":45},{"bots":3,"target":24,"aggr":0.1,"speed":0.86,"par":55},{"bots":3,"target":28,"aggr":0.15,"speed":0.87,"par":60},{"bots":4,"target":32,"aggr":0.2,"speed":0.88,"par":70},{"bots":4,"target":36,"aggr":0.25,"speed":0.9,"par":80},{"bots":5,"target":40,"aggr":0.3,"speed":0.91,"par":90},{"bots":5,"target":45,"aggr":0.35,"speed":0.92,"par":100},{"bots":6,"target":50,"aggr":0.4,"speed":0.94,"par":115}];
const UNITS = [{"name":"You","land":"#FF6B8B","body":"#E8385F","trail":"#FF6B8B99"},{"name":"Pip","land":"#4D9BFF","body":"#2C6FD6","trail":"#4D9BFF99"},{"name":"Zola","land":"#FFC93C","body":"#DDA000","trail":"#FFC93C99"},{"name":"Bix","land":"#34D17E","body":"#1FA35C","trail":"#34D17E99"},{"name":"Mango","land":"#B467FF","body":"#8A3FDB","trail":"#B467FF99"},{"name":"Kiko","land":"#FF9447","body":"#E06A1A","trail":"#FF944799"},{"name":"Rue","land":"#2CCFE8","body":"#119CB5","trail":"#2CCFE899"}];
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function readProgress(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.s = Array.isArray(d.s) ? d.s : []; d.b = Array.isArray(d.b) ? d.b : []; d.v = Array.isArray(d.v) ? d.v : [];
  return d;
}
function recordLevel(game, level, stars, value, line, lowerIsBetter) {
  const d = readProgress(game);
  while (d.s.length < level) { d.s.push(0); d.b.push(""); d.v.push(null); }
  const old = d.v[level - 1];
  const better = stars > 0 && (old === null || old === undefined || (lowerIsBetter ? value < old : value > old));
  if (stars > (Number(d.s[level - 1]) || 0)) d.s[level - 1] = stars;
  if (better) { d.v[level - 1] = value; d.b[level - 1] = line; }
  game.set("progress", JSON.stringify(d));
  return better;
}
function starLine(n) { return ["☆☆☆", "★☆☆", "★★☆", "★★★"][Math.max(0, Math.min(3, n))]; }

const N = P.n, CS = P.cs, X0 = -N * CS / 2, TAU = Math.PI * 2;
const SPOTS = [[24, 24], [10, 10], [38, 38], [38, 10], [10, 38], [24, 8], [24, 40]];
const FEED_LEVELS = 3;
function wx(x) { return X0 + x * CS; }
function wrapA(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// ---- the board ----
function landOf(st, id) { return st.counts ? st.counts[id] || 0 : 0; }
function recount(st, game) {
  st.counts = st.board.cellCounts();
  const total = N * N;
  for (const u of st.units) u.land = st.counts[u.id] || 0;
  st.pct = st.me.land / total * 100;
  game.set("pct", Math.floor(st.pct * 10) / 10);
  game.set("painted", Math.floor(st.pct));
  game.set("pctBar", Math.min(100, Math.round(st.pct / st.L.target * 100)));
  const ranked = st.units.filter((u) => u.alive || u === st.me).sort((a, b) => b.land - a.land);
  for (let i = 0; i < 4; i++) {
    const u = ranked[i];
    game.set("lb" + (i + 1), u ? (i + 1) + ". " + u.name + "  " + (u.land / total * 100).toFixed(1) + "%" : "");
  }
  st.rank = ranked.indexOf(st.me) + 1;
}

// ---- units ----
function makeUnit(st, game, i) {
  const look = UNITS[i];
  const u = { id: i + 1, name: look.name, look, bot: i > 0, alive: true, x: 0, y: 0, c: -1, r: -1, ang: 0, want: 0,
    speed: P.speed * (i > 0 ? st.L.speed : 1), out: false, trail: [], land: 0, lastLand: [0, 0], pulse: 0, respawn: 0,
    brain: { phase: "home", dist: 0, d0: 0, side: 1, legOut: 4, legSide: 4, think: 0, mean: false, chase: null, timer: 0, blocks: 0 } };
  if (i === 0) { u.a = game.find("Player"); u.tag = game.find("Player name"); }
  else {
    u.a = game.spawn("Rival", [0, 0, 0.2]);
    u.tag = game.spawn("Rival name", [0, 0, 0.4]);
    if (u.a) u.a.setColor(look.body);
    if (u.tag) { u.tag.setText(look.name); u.tag.setColor(look.body); }
  }
  return u;
}
function placeHome(st, u, cx, cy, rad) {
  st.board.fillCells(cx - rad, cy - rad, cx + rad, cy + rad, u.id);
  u.x = cx + 0.5; u.y = cy + 0.5; u.c = cx; u.r = cy;
  u.lastLand = [u.x, u.y];
  u.ang = u.want = Math.atan2(N / 2 - cy, N / 2 - cx + 0.01);
  u.out = false; u.trail = [];
  u.brain.phase = "home"; u.brain.think = 0.6 + st.R() * 0.8;
}
function alive(st, id) { const u = st.byId[id]; return !!u && u.alive; }

function kill(st, game, u, how, by) {
  if (!u.alive || st.over) return;
  u.alive = false;
  // The trail melts away: each cell goes back to what it was (if its owner is still about).
  for (let k = u.trail.length - 1; k >= 0; k--) {
    const t = u.trail[k];
    if (st.board.getCell(t.c, t.r) === u.id + 8) st.board.setCell(t.c, t.r, t.prev >= 1 && t.prev <= 7 && !alive(st, t.prev) ? 0 : t.prev);
  }
  st.board.replaceCells(u.id + 8, 0);
  u.trail = []; u.out = false;
  const p = [wx(u.x), wx(u.y), 0.5];
  game.burst(p, { color: u.look.land, color2: "#FFFFFF", count: 34, speed: 5, shape: "square" });
  if (u.bot) {
    st.board.replaceCells(u.id, 0);
    if (u.a) u.a.hide();
    if (u.tag) u.tag.hide();
    u.respawn = P.respawn + st.R() * 2;
    if (by === st.me) {
      st.kills++; game.set("kills", st.kills);
      game.popText(how === "boxed" ? "BOXED IN!" : "CUT!", [p[0], p[1] + 0.9, 1], { color: "#FFFFFF", size: 0.8 });
      game.sound("smash", 0.8); game.shake(0.25, 0.25); game.vibrate(60);
    } else game.sound("pop", 0.4);
    recount(st, game);
  } else lose(st, game, how, by);
}

function respawn(st, game, u) {
  for (let k = 0; k < 40; k++) {
    const cx = 4 + Math.floor(st.R() * (N - 8)), cy = 4 + Math.floor(st.R() * (N - 8));
    if (Math.hypot(cx - st.me.x, cy - st.me.y) < 9) continue;
    let free = true;
    for (let r = cy - P.botHome; r <= cy + P.botHome && free; r++) for (let c = cx - P.botHome; c <= cx + P.botHome; c++) if (st.board.getCell(c, r) !== 0) { free = false; break; }
    if (!free) continue;
    u.alive = true;
    placeHome(st, u, cx, cy, P.botHome);
    if (u.a) u.a.show();
    if (u.tag) u.tag.show();
    u.pulse = 1;
    recount(st, game);
    return;
  }
  u.respawn = 1;
}

/** Back on your own land with a trail out: the trail and whatever it closes in become yours. */
function claim(st, game, u) {
  const before = u.land;
  const res = st.board.claimEnclosed(u.id, u.id + 8);
  u.out = false; u.trail = [];
  // Rivals whose trails were swallowed are boxed in.
  for (const k in res.from) {
    const v = Number(k);
    if (v > 8) { const o = st.byId[v - 8]; if (o && o !== u && o.alive) kill(st, game, o, "boxed", u); }
  }
  recount(st, game);
  if (st.over) return;
  for (const o of st.units) if (o !== u && o.alive && o.land === 0 && !o.out) kill(st, game, o, "wiped", u);
  if (st.over) return;
  const gain = (u.land - before) / (N * N) * 100;
  u.pulse = 1;
  if (u === st.me) {
    st.claims++; game.set("claims", st.claims);
    const big = gain >= 3;
    game.popText("+" + gain.toFixed(1) + "%", [wx(u.x), wx(u.y) + 0.9, 1], { color: big ? "#FFD23C" : "#FFFFFF", size: big ? 0.9 : 0.6 });
    game.sound(big ? "coin" : "point", big ? 0.8 : 0.5);
    game.burst([wx(u.x), wx(u.y), 0.5], { color: u.look.land, color2: "#FFFFFF", count: big ? 30 : 14, speed: big ? 5 : 3, shape: "star" });
    if (big) { game.shake(0.12, 0.2); game.vibrate(20); }
    if (st.pct >= st.L.target) win(st, game);
  }
}

/** Steps a unit into a cell. */
function enter(st, game, u, c, r) {
  u.c = c; u.r = r;
  const v = st.board.getCell(c, r);
  if (v === u.id) { u.lastLand = [c + 0.5, r + 0.5]; if (u.out) claim(st, game, u); return; }
  if (v === u.id + 8) {
    let k = u.trail.length - 1;
    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;
    if (k >= u.trail.length - P.grace) return;          // just turned round on it: forgiven
    kill(st, game, u, "self", null);
    return;
  }
  if (v > 8) {
    const vic = st.byId[v - 8];
    if (vic && vic.alive) { kill(st, game, vic, "cut", u); if (st.over || !u.alive) return; enter(st, game, u, c, r); return; }
  }
  if (!u.out) { u.out = true; u.brain.phase = u.brain.chase ? "chase" : "out"; u.brain.dist = 0; }
  u.trail.push({ c, r, prev: v < 0 || v > 8 ? 0 : v });
  st.board.setCell(c, r, u.id + 8);
}

/** Would a rival step here? (Polite ones go round other trails; nobody wants their own.) */
function mayEnter(st, u, c, r) {
  const v = st.board.getCell(c, r);
  if (v === u.id + 8) {
    let k = u.trail.length - 1;
    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;
    return k >= u.trail.length - P.grace;
  }
  if (v > 8) return u.brain.mean && st.byId[v - 8] === u.brain.prey;   // hunters cut only their prey
  return true;
}

function move(st, game, u, dt) {
  const rate = (u.bot ? P.botTurn : P.turn) * Math.PI / 180 * dt;
  const d = wrapA(u.want - u.ang);
  u.ang = wrapA(u.ang + clamp(d, -rate, rate));
  // A hunter first stalks (slow, its "!" showing), then goes at a touch under full speed.
  const sp = u.speed * dt * (u.bot && u.brain.phase === "chase" ? (u.brain.timer > P.hunt - P.stalk ? 0.35 : 0.9) : 1);
  let nx = u.x + Math.cos(u.ang) * sp, ny = u.y + Math.sin(u.ang) * sp;
  const hitWall = nx < 0.5 || ny < 0.5 || nx > N - 0.5 || ny > N - 0.5;
  nx = clamp(nx, 0.5, N - 0.5); ny = clamp(ny, 0.5, N - 0.5);
  if (hitWall && u.bot) u.brain.wall = true;
  const c = Math.floor(nx), r = Math.floor(ny);
  if (u.bot && (c !== u.c || r !== u.r) && (!mayEnter(st, u, c, r) || (c !== u.c && r !== u.r && !mayEnter(st, u, c, u.r)))) {
    // Turn away instead. Boxed in by its own trail for good, it goes anyway; never into another's.
    u.brain.blocks++;
    if (u.brain.blocks < 6 || st.board.getCell(c, r) !== u.id + 8) {
      u.ang = wrapA(u.ang + (u.brain.blocks < 6 ? u.brain.side * Math.PI / 2 : st.R() * TAU)); u.want = u.ang;
      if (u.out) { u.brain.phase = "home"; u.brain.chase = null; }
      return;
    }
  }
  u.brain.blocks = 0;
  u.x = nx; u.y = ny;
  if (c === u.c && r === u.r) return;
  if (c !== u.c && r !== u.r) { enter(st, game, u, c, u.r); if (!u.alive || st.over) return; }
  enter(st, game, u, c, r);
}

// ---- the rivals' plans: out, sideways, back, home (and now and then a hunt) ----
/**
 * The way home: the shortest walk over the cells (never onto the unit's own trail, and keeping off
 * the cells right beside it where it can) to the nearest cell of its land. Returns the point to
 * steer for, a couple of cells along that walk.
 */
function homeTarget(st, u) {
  const B = st.board, own = u.id, trail = u.id + 8, total = N * N;
  if (!st.dist) { st.dist = new Int32Array(total); st.prev = new Int32Array(total); }
  const dist = st.dist, prev = st.prev;
  dist.fill(1e9);
  const start = clamp(u.r, 0, N - 1) * N + clamp(u.c, 0, N - 1);
  const nearTrail = (c, r) => {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && B.getCell(c + dc, r + dr) === trail) return true;
    return false;
  };
  const buckets = [[start]];
  dist[start] = 0; prev[start] = -1;
  let goal = -1;
  for (let d = 0; d < buckets.length && goal < 0; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const i of list) {
      if (dist[i] !== d) continue;
      const c = i % N, r = (i - c) / N;
      if (i !== start && B.getCell(c, r) === own) { goal = i; break; }
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;
        const v = B.getCell(nc, nr);
        if (v === trail) continue;
        const nd = d + 1 + (v !== own && nearTrail(nc, nr) ? 3 : 0);
        const j = nr * N + nc;
        if (nd < dist[j]) { dist[j] = nd; prev[j] = i; (buckets[nd] = buckets[nd] || []).push(j); }
      }
    }
  }
  if (goal < 0) return u.lastLand;
  const path = [];
  for (let i = goal; i !== start && i >= 0; i = prev[i]) path.push(i);
  path.reverse();
  const k = path[Math.min(path.length - 1, 1)];
  return [k % N + 0.5, Math.floor(k / N) + 0.5];
}
function room(x, y, m) { return x > m && y > m && x < N - m && y < N - m; }
function think(st, game, u, dt) {
  const b = u.brain, L = st.L;
  b.think -= dt;
  const spd = u.speed * dt;
  b.dist += spd;
  if (b.phase === "chase") {
    if ((b.timer -= dt) <= 0 || !b.chase || (b.prey && !b.prey.out)) { b.phase = u.out ? "home" : "idle"; b.chase = null; b.mean = false; b.prey = null; }
    else { u.want = Math.atan2(b.chase[1] + 0.5 - u.y, b.chase[0] + 0.5 - u.x); return; }
  }
  if (!u.out) {
    if (b.phase !== "leave") {
      // Pick a way out with room for the whole loop.
      for (let k = 0; k < 12; k++) {
        const a = Math.floor(st.R() * 8) * Math.PI / 4 + (st.R() - 0.5) * 0.4;
        const lo = 3 + st.R() * 4 + L.aggr * 3 + Math.min(4, u.land / 120), ls = 3 + st.R() * 5 + Math.min(4, u.land / 150);
        const side = st.R() < 0.5 ? 1 : -1;
        const ax = u.x + Math.cos(a) * (lo + 3), ay = u.y + Math.sin(a) * (lo + 3);
        const bx = ax + Math.cos(a + side * Math.PI / 2) * ls, by = ay + Math.sin(a + side * Math.PI / 2) * ls;
        if (room(ax, ay, 1.5) && room(bx, by, 1.5) || k === 11) { b.d0 = a; b.legOut = lo; b.legSide = ls; b.side = side; break; }
      }
      b.phase = "leave"; b.mean = false; b.chase = null;
    }
    u.want = b.d0;
  } else {
    const ahead = !room(u.x + Math.cos(u.ang) * 2, u.y + Math.sin(u.ang) * 2, 1);
    if (b.phase === "leave" || b.phase === "idle") { b.phase = "out"; b.dist = 0; }
    if (b.phase === "out" && (b.dist >= b.legOut || ahead || b.wall)) { b.phase = "side"; b.dist = 0; }
    else if (b.phase === "side" && (b.dist >= b.legSide || ahead || b.wall)) { b.phase = "back"; b.dist = 0; }
    else if (b.phase === "back" && (b.dist >= b.legOut + 1.5 || ahead || b.wall)) { b.phase = "home"; b.dist = 0; }
    b.wall = false;
    // Danger: someone close to a long trail sends it home.
    if (u.trail.length > 6) {
      for (const o of st.units) if (o !== u && o.alive && Math.hypot(o.x - u.x, o.y - u.y) < 3 + (1 - L.aggr) * 2) { b.phase = "home"; break; }
    }
    if (b.phase !== b.was) { b.homeT = 0; b.was = b.phase; }
    if (b.phase === "home" && (b.homeT = (b.homeT || 0) - dt) <= 0) { b.homeT = 0.1; b.home = homeTarget(st, u); }
    if (b.phase === "out") u.want = b.d0;
    else if (b.phase === "side") u.want = b.d0 + b.side * Math.PI / 2;
    else if (b.phase === "back") u.want = b.d0 + Math.PI;
    else { const h = b.home || u.lastLand; u.want = Math.atan2(h[1] - u.y, h[0] - u.x); }
  }
  // Now and then a bold rival hunts a trail nearby (yours most of all).
  if (b.think <= 0) {
    b.think = 0.45;
    if (L.aggr > 0 && st.t > P.calm && b.phase !== "chase" && st.R() < L.aggr * 0.35) {
      const reach = 3 + L.aggr * 4;
      let best = null, bd = reach, prey = null;
      for (const o of st.units) {
        if (o === u || !o.alive || !o.trail.length) continue;
        const w = o === st.me ? 1 : 0.6;
        for (let k = 0; k < o.trail.length; k += 2) {
          const t = o.trail[k], dd = Math.hypot(t.c + 0.5 - u.x, t.r + 0.5 - u.y) / w;
          if (dd < bd) { bd = dd; best = [t.c, t.r]; prey = o; }
        }
      }
      if (best) {
        b.phase = "chase"; b.chase = best; b.timer = P.hunt; b.mean = true; b.prey = prey;
        // A hunter shows itself: a "!" over its head and a whistle when it is after you.
        if (prey === st.me) { game.popText("!", [wx(u.x), wx(u.y) + 0.8, 1], { color: u.look.body, size: 0.9, life: 0.8 }); game.sound("whistle", 0.35); u.pulse = 1; }
      }
    }
  }
}

// ---- the feed's preview card plays itself ----
// It loops out the most open way, sideways, back and home (home early when a rival comes near or
// shows its "!"), the way a careful player paints.
function demoStep(st) {
  const me = st.me, B = st.board;
  const d = st.demoPlan || (st.demoPlan = { phase: "home", d0: 0, side: 1, dist: 0, last: [me.x, me.y], home: null, k: 0 });
  const own = (x, y) => B.getCell(Math.floor(x), Math.floor(y)) === me.id;
  d.dist += Math.hypot(me.x - d.last[0], me.y - d.last[1]);
  d.last = [me.x, me.y];
  if (!me.out) {
    if (d.phase !== "leave") {
      // The way out with the most unpainted floor ahead.
      let best = -1;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8;
        let free = 0;
        for (let s = 1; s <= 14; s++) {
          const x = me.x + Math.cos(a) * s, y = me.y + Math.sin(a) * s;
          if (!room(x, y, 1.5)) { if (s === 1) free = -1; break; }
          if (!own(x, y)) free += B.getCell(Math.floor(x), Math.floor(y)) === 0 ? 1 : 0.3;
        }
        if (free > best) { best = free; d.d0 = a; }
      }
      d.side = room(me.x + Math.cos(d.d0 + Math.PI / 2) * 8, me.y + Math.sin(d.d0 + Math.PI / 2) * 8, 2) ? 1 : -1;
      d.phase = "leave";
    }
    me.want = d.d0; d.home = null;
    return;
  }
  const near = st.units.some((o) => o !== me && o.alive && (Math.hypot(o.x - me.x, o.y - me.y) < 6
    || (o.brain.phase === "chase" && o.brain.prey === me)
    || me.trail.some((t, k) => k % 2 === 0 && Math.hypot(o.x - t.c - 0.5, o.y - t.r - 0.5) < 5)));
  const leg = 6 + Math.min(4, st.pct / 6);
  if (d.phase === "leave") { d.phase = "out"; d.dist = 0; }
  const ahead = !room(me.x + Math.cos(me.ang) * 2, me.y + Math.sin(me.ang) * 2, 1);
  if (d.phase === "out" && (d.dist >= leg || ahead)) { d.phase = "side"; d.dist = 0; }
  else if (d.phase === "side" && (d.dist >= leg || ahead)) { d.phase = "back"; d.dist = 0; }
  else if (d.phase === "back" && (d.dist >= leg + 2 || ahead)) d.phase = "home";
  if (near) d.phase = "home";
  if (d.phase === "out") me.want = d.d0;
  else if (d.phase === "side") me.want = d.d0 + d.side * Math.PI / 2;
  else if (d.phase === "back") me.want = d.d0 + Math.PI;
  else {
    if (d.k++ % 5 === 0 || !d.home) d.home = homeTarget(st, me);
    me.want = Math.atan2(d.home[1] - me.y, d.home[0] - me.x);
  }
}

// ---- winning and losing ----
function stars(st) { const par = st.L.par; return st.t <= par ? 3 : st.t <= par * 1.6 ? 2 : 1; }
function win(st, game) {
  if (st.over) return;
  st.over = true; st.won = true;
  const s = stars(st), secs = Math.round(st.t);
  const best = recordLevel(game, st.level, s, secs, secs + " s", true);
  game.set("won", true);
  game.set("resultTitle", s === 3 ? "Painted it!" : "Level " + st.level + " clear!");
  game.set("resultStars", starLine(s));
  game.set("resultLine1", st.pct.toFixed(1) + "% in " + secs + " s" + (best ? " · new best!" : ""));
  game.set("resultLine2", st.kills + " rivals cut · ★★★ under " + st.L.par + " s");
  // A game feed's run is the first FEED_LEVELS levels (settings.feed.results goes on while canNext).
  game.set("canNext", st.level < (game.feed.mode ? FEED_LEVELS : LEVELS.length));
  game.sound("cheer", 0.9); game.wait(0.25, () => game.sound("clear", 0.8));
  game.flash("#FFFFFF", 0.2);
  const p = [wx(st.me.x), wx(st.me.y), 1];
  for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([p[0] + game.random(-2, 2), p[1] + game.random(-2, 2), 1], { color: game.pick(["#FFD23C", st.me.look.land, "#FFFFFF"]), color2: "#FFFFFF", count: 26, speed: 6, shape: "star" }));
  game.popText("LEVEL CLEAR", [p[0], p[1] + 1.5, 1], { color: "#FFD23C", size: 1, life: 1.5 });
  game.wait(1.6, () => game.showScreen("Results"));
}
function lose(st, game, how, by) {
  if (st.over) return;
  st.over = true; st.won = false; st.how = how; st.by = by ? by.name : "";
  const words = { cut: "Cut off!", self: "Tripped on your trail!", boxed: "Boxed in!", wiped: "Land lost!" };
  game.set("won", false);
  game.set("resultTitle", words[how] || "Out!");
  game.set("resultStars", starLine(0));
  game.set("resultLine1", st.pct.toFixed(1) + "% of " + st.L.target + "%");
  game.set("resultLine2", how === "self" ? "Your own trail is a wall too: loop wide, come home"
    : (st.by ? st.by + " got you · " : "") + "watch for the \"!\" and head home");
  game.set("canNext", false);
  game.sound("over", 0.9); game.shake(0.35, 0.4); game.flash("#FF2D4A", 0.3); game.vibrate(150);
  if (st.me.a) game.tween(st.me.a, { scale: 0.01 }, 0.4, { ease: "in" });
  game.slowMotion(0.4, 0.8);
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Paint arena", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const level = clamp(Math.floor(Number(st.level || game.get("level") || 1)), 1, LEVELS.length);
    st.level = level; st.L = LEVELS[level - 1];
    st.R = rng(level * 4243 + 99);
    st.board = game.find("Board");
    st.t = 0; st.over = false; st.won = false; st.kills = 0; st.claims = 0; st.pct = 0; st.rank = 1;
    st.stick = null; st.demoPlan = null;
    st.core = { homeTarget: (u) => homeTarget(st, u) };
    // In a game feed an upward drag is the feed's swipe: there a tap points the square.
    if (game.feed.mode) game.set("steerHint", "Tap where to go · leave your land, loop back to paint it");
    // The checkered floor.
    const floor = game.find("Floor");
    if (floor && floor.setCell) for (let r = 0; r < N / 2; r++) for (let c = 0; c < N / 2; c++) if ((c + r) % 2) floor.setCell(c, r, 1);
    st.board.clearGrid(0);
    st.units = []; st.byId = {};
    for (let i = 0; i <= st.L.bots; i++) { const u = makeUnit(st, game, i); st.units.push(u); st.byId[u.id] = u; }
    st.me = st.units[0];
    for (const [i, u] of st.units.entries()) {
      const s = SPOTS[i], j = i ? Math.floor(st.R() * 5) - 2 : 0;
      placeHome(st, u, s[0] + j, s[1] - j, i ? P.botHome : P.home);
    }
    st.me.ang = st.me.want = Math.PI / 2;
    recount(st, game);
    game.set("level", level); game.set("levelName", "Level " + level); game.set("target", st.L.target);
    game.set("won", false); game.set("canNext", false); game.set("kills", 0); game.set("claims", 0); game.set("timeText", "0:00");
    game.popText("PAINT " + st.L.target + "%", [wx(st.me.x), wx(st.me.y) + 1.6, 1], { color: "#FFFFFF", size: 0.8, life: 1.4 });
    game.sound("whoosh", 0.5);
    draw(st, game, 0);
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 0.05);
    if (!st.over) {
      st.t += dt;
      const sec = Math.floor(st.t);
      if (sec !== st.shown) { st.shown = sec; game.set("timeText", Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0")); }
      if (game.feed.mode === "preview") demoStep(st);
      for (const u of st.units) {
        if (st.over) break;
        if (!u.alive) { if (u.bot && (u.respawn -= dt) <= 0) respawn(st, game, u); continue; }
        if (u.bot) think(st, game, u, dt);
        move(st, game, u, dt);
      }
    }
    draw(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview") this.stick = { x: p.x, y: p.y, moved: false }; },
    pointerMove(me, game, p) {
      const s = this.stick;
      if (!s || this.over) return;
      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
      if (d < 10) return;
      s.moved = true;
      this.me.want = Math.atan2(-dy, dx);
      // A floating stick: the centre follows the finger, so turning back is quick.
      if (d > P.stick) { s.x = p.x - dx / d * P.stick; s.y = p.y - dy / d * P.stick; }
    },
    pointerUp(me, game, p) {
      const s = this.stick;
      this.stick = null;
      // In a game feed a tap points the square at that spot (a cancelled release is the feed's swipe: nothing).
      if (game.feed.mode === "play" && s && !s.moved && p && !p.cancelled && p.world && !this.over) this.me.want = Math.atan2(p.world[1] - wx(this.me.y), p.world[0] - wx(this.me.x));
    },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      const a = { ArrowRight: 0, d: 0, ArrowUp: 90, w: 90, ArrowLeft: 180, a: 180, ArrowDown: -90, s: -90 }[key];
      if (a !== undefined && !this.over) this.me.want = a * Math.PI / 180;
    },
  },
});

/** The squares, their name tags and the camera following you. */
function draw(st, game, dt) {
  for (const u of st.units) {
    if (!u.alive) continue;
    u.pulse = Math.max(0, u.pulse - dt * 3);
    const s = 1 + u.pulse * 0.35, x = wx(u.x), y = wx(u.y);
    if (u.a && !(st.over && u === st.me && !st.won)) { u.a.setPosition(x, y, 0.2); u.a.setRotation(0, 0, u.ang * 180 / Math.PI - 90); u.a.setScale(s, s, 1); }
    if (u.tag) u.tag.setPosition(x, y + 0.62, 0.4);
  }
  const cam = game.camera;
  if (cam) {
    const tx = wx(st.me.x), ty = wx(st.me.y) + 0.8;
    st.cx = st.cx === undefined ? tx : st.cx + (tx - st.cx) * Math.min(1, dt * 6);
    st.cy = st.cy === undefined ? ty : st.cy + (ty - st.cy) * Math.min(1, dt * 6);
    cam.setPosition(st.cx, st.cy, 10);
  }
}

},
"scr_ojpsqtm": function (behaviour, libs) {"use strict";
// Level picker: colours the level tiles from the saved progress (stars, best line, locks) and
// starts the level you tap. Tiles are ordinary objects named "Level 1", "Level 2"... with
// "Level N stars", "Level N info" and "Level N lock" attached under them.
behaviour("Level picker", {
  settings: { count: 12, playScene: "Play", tileColor: "#FF5C8A", doneColor: "#FF8FB1", lockedColor: "#4A3B57", perfectColor: "#FFC93C" },
  start(me, game) {
    let d = null;
    try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
    const stars = (d && Array.isArray(d.s)) ? d.s : [], best = (d && Array.isArray(d.b)) ? d.b : [];
    // Open: the first level, and every level after one with at least a star.
    let open = 1;
    while (open < this.count && Number(stars[open - 1] || 0) > 0) open++;
    this.open = open; this.t = 0; this.busy = false;
    let total = 0;
    for (let i = 1; i <= this.count; i++) {
      const s = Math.max(0, Math.min(3, Number(stars[i - 1] || 0)));
      total += s;
      const tile = game.find("Level " + i);
      if (!tile) continue;
      const locked = i > open;
      tile.setColor(locked ? this.lockedColor : s >= 3 ? this.perfectColor : s > 0 ? this.doneColor : this.tileColor);
      const st = game.find("Level " + i + " stars");
      if (st) st.setText(locked ? "" : ["☆☆☆", "★☆☆", "★★☆", "★★★"][s]);
      const info = game.find("Level " + i + " info");
      if (info) info.setText(locked ? "" : (best[i - 1] || (i === open ? "Play!" : "")));
      const lock = game.find("Level " + i + " lock");
      if (lock) { if (locked) lock.show(); else lock.hide(); }
      // Tiles pop in one after another.
      const s0 = tile.scale;
      tile.setScale(0.01, 0.01, 1);
      game.wait(0.04 * i, () => game.tween(tile, { scale: s0 }, 0.35, { ease: "back" }));
    }
    game.set("totalStars", total);
    game.set("maxStars", this.count * 3);
    if (this.open > 1 && game.get("level") !== undefined) game.set("level", Math.min(this.open, Math.max(1, Number(game.get("level") || 1))));
  },
  update(me, game, dt) {
    // The next level to play nods now and then.
    this.t += dt;
    if (this.t > 1.6) {
      this.t = 0;
      const tile = game.find("Level " + this.open);
      if (tile && !this.busy) { const s = tile.scale; game.tween(tile, { scale: [s[0] * 1.07, s[1] * 1.07, 1] }, 0.12, { then: () => game.tween(tile, { scale: s }, 0.3, { ease: "back" }) }); }
    }
  },
  on: {
    tapAnywhere(me, game, tapped) {
      if (!tapped || this.busy) return;
      const m = /^Level (\d+)/.exec(tapped.name);
      if (!m) return;
      const i = Number(m[1]);
      const tile = game.find("Level " + i);
      if (!tile) return;
      if (i > this.open) {
        tile.flash("#FFFFFF", 0.12);
        game.sound("fail", 0.4);
        game.popText("Locked", tile.position, { color: "#FFFFFF", size: 0.5 });
        game.vibrate(20);
        return;
      }
      this.busy = true;
      game.set("level", i);
      game.sound("select", 0.7);
      game.vibrate(12);
      tile.flash("#FFFFFF", 0.15);
      game.burst(tile.position, { color: this.perfectColor, color2: "#FFFFFF", count: 24, speed: 3, shape: "star" });
      const s = tile.scale;
      game.tween(tile, { scale: [s[0] * 1.15, s[1] * 1.15, 1] }, 0.12, { ease: "out" });
      game.wait(0.28, () => game.goToScene(this.playScene));
    },
  },
});

},
};
