/* Double Up: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_j8ja8xe","name":"Double Up","mode":"2d","start":"s_ovi9m8z","scenes":[{"id":"s_ovi9m8z","name":"Menu","mode":"2d","look":"flat","objects":[{"id":"o_ucxfshx","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":8.2,"near":0.1,"far":60,"clearColor":"#1B1830","main":true}},{"id":"o_3ayep1d","name":"Big tile glow","kind":"sprite","parent":null,"position":[1.645,-1.4,-0.1],"rotation":[0,0,45],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_ce3qcz8","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":30,"axis":"z"}}],"sprite":{"color":"#6B47C9","width":1.9,"height":1.9},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_c7p9ruz","name":"Menu tile 2","kind":"sprite","parent":null,"position":[-2.4749999999999996,1.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_crjgsm8","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.7}}],"sprite":{"color":"#3E4C74","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_7l4rjol","name":"Menu tile 2 number","kind":"text","parent":"o_c7p9ruz","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"2","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_fl0pfz1","name":"Menu tile 4","kind":"sprite","parent":null,"position":[-0.825,1.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_0pbk1cb","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.82}}],"sprite":{"color":"#56649C","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_yg1aqb5","name":"Menu tile 4 number","kind":"text","parent":"o_fl0pfz1","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"4","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_j1gbauw","name":"Menu tile 8","kind":"sprite","parent":null,"position":[0.825,1.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_1nxvl87","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.94}}],"sprite":{"color":"#F2994A","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_ajy6yzq","name":"Menu tile 8 number","kind":"text","parent":"o_j1gbauw","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"8","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_sdfufde","name":"Menu tile 16","kind":"sprite","parent":null,"position":[2.4749999999999996,1.9,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_0s3ynrd","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":1.06}}],"sprite":{"color":"#F47B4B","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_vqvm9xj","name":"Menu tile 16 number","kind":"text","parent":"o_sdfufde","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"16","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_zikkbhq","name":"Menu tile 32","kind":"sprite","parent":null,"position":[-2.4749999999999996,0.25,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_dd3lc28","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.7}}],"sprite":{"color":"#EE5A5A","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_owdnbdg","name":"Menu tile 32 number","kind":"text","parent":"o_zikkbhq","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"32","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_5xvyqdm","name":"Menu tile 64","kind":"sprite","parent":null,"position":[-0.825,0.25,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_njnhtpz","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.82}}],"sprite":{"color":"#E23D3D","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_owguu4i","name":"Menu tile 64 number","kind":"text","parent":"o_5xvyqdm","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"64","size":0.66,"color":"#FFFFFF","align":"center"}},{"id":"o_7a6wle3","name":"Menu tile 128","kind":"sprite","parent":null,"position":[0.825,0.25,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_hbk9r4u","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.94}}],"sprite":{"color":"#F5C842","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_0v2umis","name":"Menu tile 128 number","kind":"text","parent":"o_7a6wle3","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"128","size":0.54,"color":"#3A2A10","align":"center"}},{"id":"o_ky7o8cn","name":"Menu tile 256","kind":"sprite","parent":null,"position":[2.4749999999999996,0.25,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_7oa2d52","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":1.06}}],"sprite":{"color":"#F0B528","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_tb6ee5r","name":"Menu tile 256 number","kind":"text","parent":"o_ky7o8cn","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"256","size":0.54,"color":"#3A2A10","align":"center"}},{"id":"o_ilnstb0","name":"Menu tile 512","kind":"sprite","parent":null,"position":[-1.6549999999999998,-1.4,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_19w2fmi","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.7}}],"sprite":{"color":"#4FCF95","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_9ikd4t9","name":"Menu tile 512 number","kind":"text","parent":"o_ilnstb0","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"512","size":0.54,"color":"#FFFFFF","align":"center"}},{"id":"o_axyidc4","name":"Menu tile 1024","kind":"sprite","parent":null,"position":[-0.0050000000000000044,-1.4,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_duqrgob","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.82}}],"sprite":{"color":"#36B7DA","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_1ue07ys","name":"Menu tile 1024 number","kind":"text","parent":"o_axyidc4","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"1024","size":0.44,"color":"#FFFFFF","align":"center"}},{"id":"o_kswer89","name":"Menu tile 2048","kind":"sprite","parent":null,"position":[1.645,-1.4,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_xmvn85s","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.12,"speed":0.94}}],"sprite":{"color":"#A46BFF","width":1.45,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_s3rmxob","name":"Menu tile 2048 number","kind":"text","parent":"o_kswer89","position":[0,-0.02,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"2048","size":0.44,"color":"#FFFFFF","align":"center"}}],"rules":[{"id":"r_5cyzr32","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_05n2f1g"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#1B1830","horizon":"#1B1830"},"post":{"enabled":true,"bloom":0.35,"bloomThreshold":0.7,"vignette":0.35,"saturation":1.1,"contrast":1,"brightness":1,"fringing":0,"sharpen":0.15},"about":"The title: tiles from 2 to 2048 in a gentle wave."},{"id":"s_5xk4ekv","name":"Play","mode":"2d","look":"flat","objects":[{"id":"o_bhwcbba","name":"Camera","kind":"camera","parent":null,"position":[0,0,10],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":8.2,"near":0.1,"far":60,"clearColor":"#1B1830","main":true}},{"id":"o_6gu36ec","name":"Board frame","kind":"sprite","parent":null,"position":[0,-0.55,-0.3],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#4A4475","width":6.94,"height":6.94},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The rim around the board."},{"id":"o_bgvva37","name":"Board","kind":"sprite","parent":null,"position":[0,-0.55,-0.25],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_o1e7a3g","kind":"script","ref":"scr_qphnjq0","name":"Double up","on":true,"settings":{"seed":0}}],"sprite":{"color":"#2B2747","width":6.7,"height":6.7},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"The board. The Double up script runs on it."},{"id":"o_o1ilrw6","name":"Cell 1","kind":"sprite","parent":null,"position":[-2.43,1.8800000000000001,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_jlfid7s","name":"Cell 2","kind":"sprite","parent":null,"position":[-0.81,1.8800000000000001,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_x90mdg4","name":"Cell 3","kind":"sprite","parent":null,"position":[0.81,1.8800000000000001,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_6b3gped","name":"Cell 4","kind":"sprite","parent":null,"position":[2.43,1.8800000000000001,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_qs2rrq6","name":"Cell 5","kind":"sprite","parent":null,"position":[-2.43,0.26,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_89sy1cy","name":"Cell 6","kind":"sprite","parent":null,"position":[-0.81,0.26,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_1as0pmo","name":"Cell 7","kind":"sprite","parent":null,"position":[0.81,0.26,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_ax1jd2s","name":"Cell 8","kind":"sprite","parent":null,"position":[2.43,0.26,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_shehkh6","name":"Cell 9","kind":"sprite","parent":null,"position":[-2.43,-1.36,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_yhsee7a","name":"Cell 10","kind":"sprite","parent":null,"position":[-0.81,-1.36,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_w1w03cm","name":"Cell 11","kind":"sprite","parent":null,"position":[0.81,-1.36,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_1f4vo5y","name":"Cell 12","kind":"sprite","parent":null,"position":[2.43,-1.36,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_44gni7g","name":"Cell 13","kind":"sprite","parent":null,"position":[-2.43,-2.9800000000000004,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_l9cgybt","name":"Cell 14","kind":"sprite","parent":null,"position":[-0.81,-2.9800000000000004,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_1ap4tf2","name":"Cell 15","kind":"sprite","parent":null,"position":[0.81,-2.9800000000000004,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_jj37z4y","name":"Cell 16","kind":"sprite","parent":null,"position":[2.43,-2.9800000000000004,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#433D6E","width":1.46,"height":1.46,"asset":"a_xwjh1tk","batch":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"ignoreTaps":true},{"id":"o_cfswdcp","name":"Score panel","kind":"sprite","parent":null,"position":[-1.65,-5.72,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#2B2747","width":3,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_izgkcsk","name":"Score label","kind":"text","parent":"o_cfswdcp","position":[0,0.35,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"SCORE","size":0.42,"color":"#D8D3F0","align":"center"}},{"id":"o_cb5b8ka","name":"Score value","kind":"text","parent":"o_cfswdcp","position":[0,-0.22,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"{score}","size":0.68,"color":"#FFFFFF","align":"center"}},{"id":"o_z89wp2u","name":"Best panel","kind":"sprite","parent":null,"position":[1.65,-5.72,-0.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"sprite":{"color":"#2B2747","width":3,"height":1.45,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true}},{"id":"o_1eet98c","name":"Best label","kind":"text","parent":"o_z89wp2u","position":[0,0.35,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"BEST","size":0.42,"color":"#D8D3F0","align":"center"}},{"id":"o_7h4rk2u","name":"Best value","kind":"text","parent":"o_z89wp2u","position":[0,-0.22,0.05],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"{bestScore}","size":0.68,"color":"#F5C842","align":"center"}},{"id":"o_afdqv10","name":"Goal line","kind":"text","parent":null,"position":[0,-6.85,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"Join the numbers and get to 2048","size":0.42,"color":"#BDB6E2","align":"center"}},{"id":"o_l4wgk30","name":"Tile","kind":"sprite","parent":null,"position":[40,40,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"sprite":{"color":"#3E4C74","width":1.46,"height":1.46,"asset":"a_xwjh1tk"},"physics":{"body":"none","shape":"box","mass":1,"bounce":0,"friction":0.5,"drag":0,"gravityScale":1,"lockZ":true,"lockRotation":true},"about":"Template: a number tile. The script tints it by its value."},{"id":"o_qntusew","name":"Tile number","kind":"text","parent":null,"position":[40,40,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"text":{"text":"2","size":0.66,"color":"#FFFFFF","align":"center"},"about":"Template: the number on a tile."}],"rules":[{"id":"r_caz089w","name":"Save best","on":true,"when":[{"type":"varChanged","params":{"name":"bestScore"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"A new best score is saved on the device at once."},{"id":"r_d6lby43","name":"Save biggest tile","on":true,"when":[{"type":"varChanged","params":{"name":"bestTile"}}],"then":[{"type":"save","params":{}}],"group":"progress"}],"hud":["sc_60szfq5"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#1B1830","horizon":"#1B1830"},"post":{"enabled":true,"bloom":0.35,"bloomThreshold":0.7,"vignette":0.35,"saturation":1.1,"contrast":1,"brightness":1,"fringing":0,"sharpen":0.15},"about":"The 4×4 board. The Double up script spawns tiles from the hidden templates and slides them."}],"screens":[{"id":"sc_60szfq5","name":"Board HUD","kind":"hud","elements":[{"id":"e_x8617gp","type":"text","text":"DOUBLE UP","anchor":"top","align":"left","size":"normal","color":"#F5C842"},{"id":"e_nlfwkmf","type":"text","text":"⏱ {timeLeft}","anchor":"top","align":"center","size":"big","color":"#FFFFFF","showWhen":{"name":"feedMode","op":"eq","value":"play"}},{"id":"e_7fmxx17","type":"button","text":"II","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]},{"id":"e_eevfjqn","type":"button","text":"↶ Undo ×{undoLeft}","anchor":"bottom","align":"center","style":"ghost","actions":[{"type":"callScript","params":{"target":"Board","method":"undo"}}]},{"id":"e_61fweoa","type":"text","text":"{tip}","anchor":"bottom","size":"small","color":"#C9C3E6","showWhen":{"name":"moves","op":"lt","value":4}}],"pausesGame":false},{"id":"sc_wh4ga9c","name":"Pause","kind":"overlay","elements":[{"id":"e_nwotsxr","type":"text","text":"Paused","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_h9b67od","type":"text","text":"Score {score} · biggest tile {maxTile}","anchor":"center","color":"#9FC3FF"},{"id":"e_1dbqqtc","type":"button","text":"Resume","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_iiqdrdp","type":"button","text":"New game","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_mlpf9ki","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(22,19,40,0.9)","pausesGame":true},{"id":"sc_1alyh5i","name":"Results","kind":"overlay","elements":[{"id":"e_y9ua2ac","type":"text","text":"{resultTitle}","anchor":"center","size":"big","color":"#FFFFFF"},{"id":"e_9eubwca","type":"text","text":"{score}","anchor":"center","size":"huge","color":"#F5C842"},{"id":"e_mjgfo93","type":"text","text":"New best!","anchor":"center","color":"#9FC3FF","showWhen":{"name":"newBest","op":"eq","value":true}},{"id":"e_e73k08l","type":"text","text":"Best {bestScore}","anchor":"center","color":"#9FC3FF","showWhen":{"name":"newBest","op":"eq","value":false}},{"id":"e_znw0ubu","type":"text","text":"{resultMedal}","anchor":"center","size":"big","color":"#F5C842"},{"id":"e_og4692l","type":"text","text":"{resultLine}","anchor":"center","size":"small","color":"#C9C3E6"},{"id":"e_3ckwios","type":"spacer","anchor":"center"},{"id":"e_8j6qsjd","type":"button","text":"Play again","anchor":"center","size":"big","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_qg30j2x","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(22,19,40,0.9)","pausesGame":false},{"id":"sc_8ibda2a","name":"You made it","kind":"overlay","elements":[{"id":"e_yczi1j3","type":"text","text":"2048!","anchor":"center","size":"huge","color":"#A46BFF"},{"id":"e_tx2cyu2","type":"text","text":"You made the big tile","anchor":"center","color":"#FFFFFF"},{"id":"e_1x33ffs","type":"text","text":"Score {score}","anchor":"center","size":"big","color":"#F5C842"},{"id":"e_qf2emc9","type":"spacer","anchor":"center"},{"id":"e_p1uphb0","type":"button","text":"Keep going","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"hideScreen","params":{"screen":"You made it"}}]},{"id":"e_c6wv730","type":"button","text":"New game","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"You made it"}},{"type":"restartScene","params":{}}]}],"background":"rgba(22,19,40,0.9)","pausesGame":true},{"id":"sc_05n2f1g","name":"Title screen","kind":"hud","elements":[{"id":"e_b58te61","type":"spacer","anchor":"top"},{"id":"e_sbz4dk1","type":"text","text":"DOUBLE","anchor":"top","size":"huge","color":"#FFFFFF"},{"id":"e_kpzt96l","type":"text","text":"UP","anchor":"top","size":"huge","color":"#F5C842"},{"id":"e_5h73pdh","type":"text","text":"Slide, merge, make 2048","anchor":"top","color":"#9FC3FF"},{"id":"e_ltzjpc4","type":"text","text":"How to play","anchor":"bottom","size":"small","color":"#F5C842"},{"id":"e_p17sez1","type":"text","text":"Swipe to slide every tile","anchor":"bottom","size":"small","color":"#C9C3E6"},{"id":"e_ll0ldzb","type":"text","text":"Two equal tiles merge into one","anchor":"bottom","size":"small","color":"#C9C3E6"},{"id":"e_jkwsrkk","type":"text","text":"Make the 2048 tile · one undo per game","anchor":"bottom","size":"small","color":"#C9C3E6"},{"id":"e_e1f7zrw","type":"spacer","anchor":"bottom"},{"id":"e_09ie814","type":"button","text":"Play","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_u91ce9s","type":"text","text":"Best {bestScore} · biggest tile {bestTile}","anchor":"bottom","size":"small","color":"#F5C842"}],"pausesGame":false}],"variables":[{"name":"score","type":"number","value":0,"saved":false},{"name":"bestScore","type":"number","value":0,"saved":true},{"name":"bestTile","type":"number","value":0,"saved":true},{"name":"maxTile","type":"number","value":0,"saved":false},{"name":"moves","type":"number","value":0,"saved":false},{"name":"undoLeft","type":"number","value":1,"saved":false},{"name":"reached2048","type":"boolean","value":false,"saved":false},{"name":"newBest","type":"boolean","value":false,"saved":false},{"name":"resultTitle","type":"string","value":"","saved":false},{"name":"resultMedal","type":"string","value":"","saved":false},{"name":"resultLine","type":"string","value":"","saved":false},{"name":"timeLeft","type":"number","value":120,"saved":false},{"name":"tip","type":"string","value":"Swipe to slide · equal tiles merge","saved":false}],"assets":[{"id":"a_xwjh1tk","name":"Block tile","kind":"image","source":"library","bytes":1746,"meta":{"width":256,"height":256,"url":"library/block-tile.webp","generated":"higgsfield"},"createdAt":1796690905785,"mime":"image/webp"}],"scripts":[{"id":"scr_qphnjq0","name":"Double up","from":"developer","lang":"js","source":"// Double up: slide every tile one way; two equal tiles that meet merge into their sum, then a new\n// 2 (or now and then a 4) drops into an empty cell. The board is 16 numbers (0 = empty), row by row\n// from the top left. The rules are pure functions (slide, canMove) the tests and the bot share.\nconst N = 4, P = 1.62, S = 1.46, BY = -0.55, SLIDE = 0.1, FEED_SECONDS = 120;\nconst COLORS = { 2: \"#9EC5FF\", 4: \"#7FE0D0\", 8: \"#F2994A\", 16: \"#F47B4B\", 32: \"#EE5A5A\", 64: \"#E23D3D\", 128: \"#F5C842\", 256: \"#F0B528\", 512: \"#4FCF95\", 1024: \"#36B7DA\", 2048: \"#A46BFF\" };\nconst DARK_TEXT = { 2: true, 4: true, 128: true, 256: true };\nconst DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };\nfunction makeRng(seed) {\n  let s = (Math.floor(Number(seed) || 0) >>> 0) || ((Math.random() * 4294967295) >>> 0) || 1;\n  return function () {\n    s = (s + 0x6D2B79F5) >>> 0;\n    let t = s;\n    t = Math.imul(t ^ (t >>> 15), t | 1);\n    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);\n    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;\n  };\n}\n\nfunction colorOf(v) { return COLORS[v] || \"#FF4FA3\"; }\nfunction X(c) { return (c - 1.5) * P; }\nfunction Y(r) { return BY + (1.5 - r) * P; }\nfunction idx(r, c) { return r * N + c; }\n// Words (\"Double merge!\") pop in the strip between the board and the score boxes, never on the numbers.\nconst POP_Y = BY - 2 * P - 0.98, BOX_Y = -5.72, GOAL_Y = -6.85;\n/**\n * The camera. In a feed the clock stands 64 px lower and the feed's own Skip tab (52 by 60 px) sits on the right edge\n * with its middle at 62% of the height: the board goes under the clock, and its cells and the boxes stay clear of the tab.\n */\nfunction frame(game) {\n  const s = game.screen, w = s && s.width > 0 ? s.width : 390, h = s && s.height > 0 ? s.height : 844, feed = !!game.feed.mode;\n  const half = 1.5 * P + S / 2, top = BY + 2 * P + 0.23, bottom = GOAL_Y - 0.25, over = feed ? 114 : 58, under = 94, tab = h * 0.62 - 30;\n  const beside = feed ? (w / 2 - 52) / half : 999, above = (tab - over) / (top - BY + half);\n  const px = Math.max(8, Math.min(w / 7.2, (h - over - under) / (top - bottom), Math.max(beside, above)));\n  let y = (h - over - under - (top - bottom) * px) * 0.25, low = 0;\n  if (px > beside) {\n    y = Math.max(0, Math.min(y, tab - over - (top - BY + half) * px));\n    low = Math.max(0, (tab + 68 - over - y) / px - (top - BOX_Y - 0.73));   // the boxes start under the tab\n  }\n  for (const [n, at] of [[\"Score panel\", BOX_Y], [\"Best panel\", BOX_Y], [\"Goal line\", GOAL_Y]]) { const a = game.find(n); if (a) a.setPosition(a.x, at - low, a.z); }\n  game.fitWidth(w / px);\n  if (game.camera) game.camera.setPosition(0, top + (over + y - h / 2) / px, 10);\n}\n\n/** The cells of line i in the order tiles travel through them: the first one is the wall they slide to. */\nfunction lineCells(dir, i) {\n  const out = [];\n  for (let k = 0; k < N; k++) {\n    if (dir === \"left\") out.push([i, k]);\n    else if (dir === \"right\") out.push([i, N - 1 - k]);\n    else if (dir === \"up\") out.push([k, i]);\n    else out.push([N - 1 - k, i]);\n  }\n  return out;\n}\n\n/** Slides a board one way: the new board, the points made, whether anything moved and every tile's trip. */\nfunction slide(grid, dir) {\n  const out = grid.slice();\n  let gained = 0, moved = false, merges = 0;\n  const moves = [];\n  for (let i = 0; i < N; i++) {\n    const cells = lineCells(dir, i);\n    const res = [0, 0, 0, 0], merged = [false, false, false, false];\n    let last = -1;\n    for (let k = 0; k < N; k++) {\n      const [r, c] = cells[k];\n      const v = grid[idx(r, c)];\n      if (!v) continue;\n      if (last >= 0 && res[last] === v && !merged[last]) {\n        res[last] = v * 2; merged[last] = true; gained += v * 2; merges++; moved = true;\n        moves.push({ from: [r, c], to: cells[last], merge: true, value: v * 2 });\n      } else {\n        last++;\n        res[last] = v;\n        if (last !== k) moved = true;\n        moves.push({ from: [r, c], to: cells[last], merge: false, value: v });\n      }\n    }\n    for (let k = 0; k < N; k++) out[idx(cells[k][0], cells[k][1])] = res[k];\n  }\n  return { grid: out, gained, moved, merges, moves };\n}\n\nfunction canMove(grid) {\n  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {\n    const v = grid[idx(r, c)];\n    if (!v) return true;\n    if (c < N - 1 && grid[idx(r, c + 1)] === v) return true;\n    if (r < N - 1 && grid[idx(r + 1, c)] === v) return true;\n  }\n  return false;\n}\n\nfunction maxOf(grid) { return grid.reduce((m, v) => Math.max(m, v), 0); }\n\n// ---------- drawing ----------\n\nfunction textScale(v) { const d = String(v).length; return d <= 2 ? 1 : d === 3 ? 0.82 : d === 4 ? 0.66 : 0.54; }\n\nfunction spawnTile(st, game, i, v, how) {\n  const r = Math.floor(i / N), c = i % N;\n  const a = game.spawn(\"Tile\", [X(c), Y(r), 0]);\n  const t = game.spawn(\"Tile number\", [X(c), Y(r) - 0.02, 0.05]);\n  if (a) a.setColor(colorOf(v));\n  if (t) { t.setText(String(v)); t.setColor(DARK_TEXT[v] ? \"#1B1830\" : \"#FFFFFF\"); }\n  const k = textScale(v);\n  if (how === \"new\") {\n    if (a) { a.setScale(0.1, 0.1, 1); game.tween(a, { scale: [1, 1, 1] }, 0.16, { ease: \"back\" }); }\n    if (t) { t.setScale(0.1 * k, 0.1 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.16, { ease: \"back\" }); }\n  } else if (how === \"merge\") {\n    if (a) { a.setScale(1.22, 1.22, 1); game.tween(a, { scale: [1, 1, 1] }, 0.2, { ease: \"back\" }); }\n    if (t) { t.setScale(1.22 * k, 1.22 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.2, { ease: \"back\" }); }\n  } else if (t) t.setScale(k, k, 1);\n  st.tiles[i] = { a, t, v };\n}\n\nfunction clearTile(tile) { if (!tile) return; if (tile.a) tile.a.destroy(); if (tile.t) tile.t.destroy(); }\n\nfunction redrawAll(st, game) {\n  for (const t of st.tiles) clearTile(t);\n  st.tiles = new Array(N * N).fill(null);\n  st.grid.forEach((v, i) => { if (v) spawnTile(st, game, i, v, \"new\"); });\n}\n\nfunction addRandom(st, game) {\n  const empty = [];\n  st.grid.forEach((v, i) => { if (!v) empty.push(i); });\n  if (!empty.length) return -1;\n  const i = empty[Math.floor(st.rng() * empty.length)];\n  const v = st.rng() < 0.1 ? 4 : 2;\n  st.grid[i] = v;\n  if (game) spawnTile(st, game, i, v, \"new\");\n  return i;\n}\n\nfunction setVars(st, game) {\n  game.set(\"score\", st.score);\n  game.set(\"maxTile\", maxOf(st.grid));\n  game.set(\"moves\", st.moves);\n  game.set(\"undoLeft\", st.undoLeft);\n}\n\n// ---------- a move ----------\n\nfunction move(st, game, dir) {\n  if (st.over) return false;\n  if (game.time < st.busyUntil) { st.queued = dir; return false; }\n  const res = slide(st.grid, dir);\n  if (!res.moved) {\n    // Nothing can go that way: the tiles lean a little and come back.\n    const d = DIRS[dir];\n    for (const t of st.tiles) if (t && t.a) { const p = t.a.position; game.tween(t.a, { position: [p[0] + d[1] * 0.08, p[1] - d[0] * 0.08, p[2]] }, 0.05, { then: () => game.tween(t.a, { position: p }, 0.1, { ease: \"out\" }) }); }\n    game.sound(\"click\", 0.2);\n    return false;\n  }\n  st.undo = { grid: st.grid.slice(), score: st.score, moves: st.moves };\n  const old = st.tiles;\n  st.tiles = new Array(N * N).fill(null);\n  const mergedAt = [], dead = [];\n  // Moves come line by line in travel order, so a merge always finds its partner already in place.\n  for (const m of res.moves) {\n    const from = idx(m.from[0], m.from[1]), to = idx(m.to[0], m.to[1]);\n    const tile = old[from];\n    if (!tile) continue;\n    const pos = [X(m.to[1]), Y(m.to[0]), 0];\n    if (tile.a) game.tween(tile.a, { position: pos }, SLIDE, { ease: \"out\" });\n    if (tile.t) game.tween(tile.t, { position: [pos[0], pos[1] - 0.02, 0.05] }, SLIDE, { ease: \"out\" });\n    if (m.merge) {\n      // Both tiles go; a new one pops in their place once they meet.\n      dead.push(tile);\n      if (st.tiles[to]) dead.push(st.tiles[to]);\n      st.tiles[to] = null;\n      mergedAt.push({ i: to, v: m.value });\n    } else st.tiles[to] = tile;\n  }\n  st.grid = res.grid;\n  st.score += res.gained;\n  st.moves++;\n  st.busyUntil = game.time + SLIDE + 0.02;\n  game.wait(SLIDE, () => {\n    for (const t of dead) clearTile(t);\n    for (const m of mergedAt) {\n      spawnTile(st, game, m.i, m.v, \"merge\");\n      const r = Math.floor(m.i / N), c = m.i % N, at = [X(c), Y(r), 0.3];\n      game.burst(at, { color: colorOf(m.v), color2: \"#FFFFFF\", count: m.v >= 128 ? 26 : 12, speed: m.v >= 128 ? 4 : 2.5, shape: m.v >= 128 ? \"star\" : \"square\", size: 0.12 });\n      if (m.v >= 64) game.popText(\"+\" + m.v, [at[0], at[1] + 0.5, 0.6], { color: \"#FFFFFF\", size: 0.42 });\n    }\n    addRandom(st, game);\n    afterMove(st, game);\n  });\n  if (res.merges) {\n    const top = Math.max(...mergedAt.map((m) => m.v));\n    game.sound(res.merges >= 2 ? \"combo\" : top >= 128 ? \"coin\" : \"pop\", res.merges >= 2 ? 0.7 : 0.5);\n    st.streak++;\n    if (res.merges >= 2) game.popText(res.merges >= 3 ? \"Triple merge!\" : \"Double merge!\", [0, POP_Y, 0.6], { color: \"#FFD86B\", size: 0.62, rise: 0.35 });\n    else if (st.streak > 0 && st.streak % 6 === 0) game.popText(\"Streak \" + st.streak + \"!\", [0, POP_Y, 0.6], { color: \"#9FE8C4\", size: 0.6, rise: 0.35 });\n    game.vibrate(res.merges >= 2 ? 25 : 10);\n  } else { st.streak = 0; game.sound(\"whoosh\", 0.18); }\n  setVars(st, game);\n  return true;\n}\n\nfunction afterMove(st, game) {\n  const top = maxOf(st.grid);\n  setVars(st, game);\n  if (top > st.maxSeen) {\n    st.maxSeen = top;\n    if (top >= 128) {\n      game.popText(top + \"!\", [0, POP_Y, 0.6], { color: colorOf(top), size: 0.9, life: 1.2, rise: 0.25 });\n      game.flash(colorOf(top), 0.15); game.shake(0.12, 0.2);\n      game.postPulse({ bloom: 0.9 }, 0.5);\n    }\n    if (top > Number(game.get(\"bestTile\") || 0)) game.set(\"bestTile\", top);\n  }\n  if (top >= 2048 && !st.won) {\n    st.won = true;\n    game.set(\"reached2048\", true);\n    game.sound(\"cheer\", 0.9);\n    for (let k = 0; k < 6; k++) game.wait(k * 0.12, () => game.burst([game.random(-3, 3), game.random(-3, 4), 0.6], { color: game.pick([\"#A46BFF\", \"#F5C842\", \"#4FCF95\", \"#36B7DA\"]), color2: \"#FFFFFF\", count: 30, speed: 5, shape: \"star\" }));\n    // The card stops the game: not in a game feed, where the run goes on against the clock.\n    if (!game.feed.mode) game.wait(0.6, () => game.showScreen(\"You made it\"));\n  }\n  if (st.score > Number(game.get(\"bestScore\") || 0)) { game.set(\"bestScore\", st.score); st.newBest = true; }\n  if (!canMove(st.grid)) gameOver(st, game);\n}\n\nfunction medal(top) {\n  if (top >= 2048) return \"🏆 Crown tile\";\n  if (top >= 1024) return \"🥇 Gold medal\";\n  if (top >= 512) return \"🥈 Silver medal\";\n  if (top >= 256) return \"🥉 Bronze medal\";\n  return \"Reach 256 for a medal\";\n}\n\nfunction gameOver(st, game) {\n  if (st.over) return;\n  st.over = true;\n  const top = maxOf(st.grid);\n  game.set(\"newBest\", !!st.newBest);\n  game.set(\"resultTitle\", st.won ? \"What a run!\" : \"No more moves\");\n  game.set(\"resultMedal\", medal(top));\n  game.set(\"resultLine\", \"Biggest tile \" + top + \" · \" + st.moves + \" moves\");\n  game.sound(\"over\", 0.7);\n  game.shake(0.2, 0.35);\n  if (game.setPost) game.setPost({ saturation: 0.45 });\n  let k = 0;\n  for (const t of st.tiles) if (t && t.a) { const a = t.a; game.wait(0.03 * k++, () => a.setOpacity(0.55)); }\n  game.wait(1.2, () => game.showScreen(\"Results\"));\n}\n\n// ---------- in a game feed ----------\n\n/** The round's clock ran out: the score so far is the run's (the feed takes the Results screen). */\nfunction timeUp(st, game) {\n  if (st.over) return;\n  st.over = true;\n  const top = maxOf(st.grid);\n  game.set(\"newBest\", false);\n  game.set(\"resultTitle\", \"Time!\");\n  game.set(\"resultMedal\", medal(top));\n  game.set(\"resultLine\", \"Biggest tile \" + top + \" · \" + st.moves + \" moves\");\n  game.sound(\"over\", 0.7);\n  game.wait(0.8, () => game.showScreen(\"Results\"));\n}\n/** A tap in a feed slides towards the side of the board it lands on (up and down swipes are the feed's). */\nfunction tapDir(w) {\n  const dx = w[0], dy = w[1] - BY;\n  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? \"right\" : \"left\") : (dy > 0 ? \"up\" : \"down\");\n}\n/** The feed's preview card plays itself: the slide that leaves the most room and merges the most, rarely up. */\nfunction demoStep(st, game, dt) {\n  if (st.over || game.time < st.busyUntil) return;\n  st.botWait -= dt;\n  if (st.botWait > 0) return;\n  st.botWait = 0.3 + Math.random() * 0.2;\n  let best = null, bestScore = -Infinity;\n  for (const dir of [\"down\", \"left\", \"right\", \"up\"]) {\n    const res = slide(st.grid, dir);\n    if (!res.moved) continue;\n    const empty = res.grid.filter((v) => !v).length;\n    const corner = res.grid[idx(N - 1, 0)] === maxOf(res.grid) ? 3 : 0;\n    const score = empty + res.merges * 1.5 + corner + (dir === \"up\" ? -6 : 0) + Math.random() * 1.5;\n    if (score > bestScore) { bestScore = score; best = dir; }\n  }\n  if (best) move(st, game, best);\n}\n\nbehaviour(\"Double up\", {\n  settings: { seed: 0 },\n  start(me, game) {\n    const st = this;\n    st.rng = makeRng(st.seed);\n    st.grid = new Array(N * N).fill(0);\n    st.tiles = new Array(N * N).fill(null);\n    st.score = 0; st.moves = 0; st.undo = null; st.undoLeft = 1; st.busyUntil = 0; st.queued = null;\n    st.over = false; st.won = false; st.newBest = false; st.streak = 0; st.maxSeen = 2; st.down = null; st.fired = false;\n    game.set(\"newBest\", false); game.set(\"reached2048\", false);\n    // A game feed's run: a round against the clock, taps on a side of the board slide that way.\n    st.clock = FEED_SECONDS; st.botWait = 0.6;\n    if (game.feed.mode === \"play\") { game.set(\"timeLeft\", FEED_SECONDS); game.set(\"tip\", \"Swipe sideways or tap a side of the board\"); }\n    frame(game);\n    // Two tiles to start.\n    game.wait(0.25, () => { addRandom(st, game); addRandom(st, game); setVars(st, game); game.sound(\"pop\", 0.4); });\n    setVars(st, game);\n    me.undo = () => {\n      if (st.over) return;\n      if (!st.undo || st.undoLeft <= 0) {\n        game.popText(st.undoLeft <= 0 ? \"No undo left\" : \"Nothing to undo\", [0, POP_Y, 0.6], { color: \"#FFFFFF\", size: 0.55, rise: 0.35 });\n        game.sound(\"fail\", 0.4);\n        return;\n      }\n      st.grid = st.undo.grid; st.score = st.undo.score; st.moves = st.undo.moves; st.undo = null; st.undoLeft--;\n      redrawAll(st, game); setVars(st, game);\n      game.sound(\"whoosh\", 0.6);\n      game.popText(\"Undone\", [0, POP_Y, 0.6], { color: \"#9FC3FF\", size: 0.6, rise: 0.35 });\n    };\n    // Hooks for the tests and the bot: the pure rules.\n    st.core = { slide, canMove, maxOf, move: (dir) => move(st, game, dir) };\n  },\n  update(me, game, dt) {\n    const st = this;\n    if (game.feed.mode === \"play\" && !st.over) {\n      st.clock -= dt;\n      const shown = Math.max(0, Math.ceil(st.clock));\n      if (shown !== game.get(\"timeLeft\")) { game.set(\"timeLeft\", shown); if (shown <= 5 && shown > 0) game.sound(\"click\", 0.5); }\n      if (st.clock <= 0) timeUp(st, game);\n    }\n    if (game.feed.mode === \"preview\") demoStep(st, game, dt);\n    if (st.queued && game.time >= st.busyUntil) { const d = st.queued; st.queued = null; move(st, game, d); }\n  },\n  on: {\n    pointerDown(me, game, p) { if (game.feed.mode === \"preview\") return; this.down = p && p.world ? p.world : null; this.fired = false; },\n    pointerMove(me, game, p) {\n      const st = this;\n      if (!st.down || st.fired || !p || !p.world) return;\n      const dx = p.world[0] - st.down[0], dy = p.world[1] - st.down[1];\n      if (Math.hypot(dx, dy) < 0.5) return;\n      st.fired = true;\n      move(st, game, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? \"right\" : \"left\") : (dy > 0 ? \"up\" : \"down\"));\n    },\n    pointerUp(me, game, p) {\n      const st = this, down = st.down;\n      st.down = null;\n      // In a feed a tap slides towards its side of the board; a release the feed took (a vertical swipe) does nothing.\n      if (game.feed.mode !== \"play\" || !down || st.fired || !p || p.cancelled || !p.world) return;\n      if (Math.hypot(p.world[0] - down[0], p.world[1] - down[1]) < 0.4) move(st, game, tapDir(down));\n    },\n    keyDown(me, game, key) {\n      const k = String(key);\n      const dir = k === \"ArrowLeft\" || k === \"a\" ? \"left\" : k === \"ArrowRight\" || k === \"d\" ? \"right\" : k === \"ArrowUp\" || k === \"w\" ? \"up\" : k === \"ArrowDown\" || k === \"s\" ? \"down\" : \"\";\n      if (dir) move(this, game, dir);\n    },\n  },\n});\n","settings":[{"key":"seed","label":"Deal (0 = a new one each game)","value":0,"min":0,"max":9999,"step":1}],"createdAt":1796690905785,"updatedAt":1796690905785,"steps":["Start with two tiles on an empty 4×4 board.","A swipe (or an arrow key) slides every tile that way as far as it goes; two equal tiles that meet merge into their sum and score it.","After every move that changed the board, a 2 (one time in ten a 4) drops into an empty cell.","Reach the 2048 tile to win, then keep going. When the board is full and no neighbours match, the game is over.","Undo takes back the last move, once per game. The best score and the biggest tile are saved."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"clean","primary":"#F5C842","accent":"#9FC3FF","text":"#FFFFFF","panel":"rgba(30,26,54,0.92)","radius":14},"feed":{"play":{"scene":"Play"},"preview":{"scene":"Play","autoplay":"none"},"results":{"screens":["Results"]},"score":"score","verticalInput":true,"length":"medium","moods":["brainy","chill"],"category":"quiz","palette":["#1B1830","#2B2747","#A46BFF","#9EC5FF","#F5C842","#FFFFFF"]}},"createdAt":1796690905785,"updatedAt":1796690905785,"example":"doubleup"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{"a_xwjh1tk":"assets/a_xwjh1tk.webp"}};
window.__MMINER_SCRIPTS__ = {
"scr_qphnjq0": function (behaviour, libs) {"use strict";
// Double up: slide every tile one way; two equal tiles that meet merge into their sum, then a new
// 2 (or now and then a 4) drops into an empty cell. The board is 16 numbers (0 = empty), row by row
// from the top left. The rules are pure functions (slide, canMove) the tests and the bot share.
const N = 4, P = 1.62, S = 1.46, BY = -0.55, SLIDE = 0.1, FEED_SECONDS = 120;
const COLORS = { 2: "#9EC5FF", 4: "#7FE0D0", 8: "#F2994A", 16: "#F47B4B", 32: "#EE5A5A", 64: "#E23D3D", 128: "#F5C842", 256: "#F0B528", 512: "#4FCF95", 1024: "#36B7DA", 2048: "#A46BFF" };
const DARK_TEXT = { 2: true, 4: true, 128: true, 256: true };
const DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
function makeRng(seed) {
  let s = (Math.floor(Number(seed) || 0) >>> 0) || ((Math.random() * 4294967295) >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function colorOf(v) { return COLORS[v] || "#FF4FA3"; }
function X(c) { return (c - 1.5) * P; }
function Y(r) { return BY + (1.5 - r) * P; }
function idx(r, c) { return r * N + c; }
// Words ("Double merge!") pop in the strip between the board and the score boxes, never on the numbers.
const POP_Y = BY - 2 * P - 0.98, BOX_Y = -5.72, GOAL_Y = -6.85;
/**
 * The camera. In a feed the clock stands 64 px lower and the feed's own Skip tab (52 by 60 px) sits on the right edge
 * with its middle at 62% of the height: the board goes under the clock, and its cells and the boxes stay clear of the tab.
 */
function frame(game) {
  const s = game.screen, w = s && s.width > 0 ? s.width : 390, h = s && s.height > 0 ? s.height : 844, feed = !!game.feed.mode;
  const half = 1.5 * P + S / 2, top = BY + 2 * P + 0.23, bottom = GOAL_Y - 0.25, over = feed ? 114 : 58, under = 94, tab = h * 0.62 - 30;
  const beside = feed ? (w / 2 - 52) / half : 999, above = (tab - over) / (top - BY + half);
  const px = Math.max(8, Math.min(w / 7.2, (h - over - under) / (top - bottom), Math.max(beside, above)));
  let y = (h - over - under - (top - bottom) * px) * 0.25, low = 0;
  if (px > beside) {
    y = Math.max(0, Math.min(y, tab - over - (top - BY + half) * px));
    low = Math.max(0, (tab + 68 - over - y) / px - (top - BOX_Y - 0.73));   // the boxes start under the tab
  }
  for (const [n, at] of [["Score panel", BOX_Y], ["Best panel", BOX_Y], ["Goal line", GOAL_Y]]) { const a = game.find(n); if (a) a.setPosition(a.x, at - low, a.z); }
  game.fitWidth(w / px);
  if (game.camera) game.camera.setPosition(0, top + (over + y - h / 2) / px, 10);
}

/** The cells of line i in the order tiles travel through them: the first one is the wall they slide to. */
function lineCells(dir, i) {
  const out = [];
  for (let k = 0; k < N; k++) {
    if (dir === "left") out.push([i, k]);
    else if (dir === "right") out.push([i, N - 1 - k]);
    else if (dir === "up") out.push([k, i]);
    else out.push([N - 1 - k, i]);
  }
  return out;
}

/** Slides a board one way: the new board, the points made, whether anything moved and every tile's trip. */
function slide(grid, dir) {
  const out = grid.slice();
  let gained = 0, moved = false, merges = 0;
  const moves = [];
  for (let i = 0; i < N; i++) {
    const cells = lineCells(dir, i);
    const res = [0, 0, 0, 0], merged = [false, false, false, false];
    let last = -1;
    for (let k = 0; k < N; k++) {
      const [r, c] = cells[k];
      const v = grid[idx(r, c)];
      if (!v) continue;
      if (last >= 0 && res[last] === v && !merged[last]) {
        res[last] = v * 2; merged[last] = true; gained += v * 2; merges++; moved = true;
        moves.push({ from: [r, c], to: cells[last], merge: true, value: v * 2 });
      } else {
        last++;
        res[last] = v;
        if (last !== k) moved = true;
        moves.push({ from: [r, c], to: cells[last], merge: false, value: v });
      }
    }
    for (let k = 0; k < N; k++) out[idx(cells[k][0], cells[k][1])] = res[k];
  }
  return { grid: out, gained, moved, merges, moves };
}

function canMove(grid) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const v = grid[idx(r, c)];
    if (!v) return true;
    if (c < N - 1 && grid[idx(r, c + 1)] === v) return true;
    if (r < N - 1 && grid[idx(r + 1, c)] === v) return true;
  }
  return false;
}

function maxOf(grid) { return grid.reduce((m, v) => Math.max(m, v), 0); }

// ---------- drawing ----------

function textScale(v) { const d = String(v).length; return d <= 2 ? 1 : d === 3 ? 0.82 : d === 4 ? 0.66 : 0.54; }

function spawnTile(st, game, i, v, how) {
  const r = Math.floor(i / N), c = i % N;
  const a = game.spawn("Tile", [X(c), Y(r), 0]);
  const t = game.spawn("Tile number", [X(c), Y(r) - 0.02, 0.05]);
  if (a) a.setColor(colorOf(v));
  if (t) { t.setText(String(v)); t.setColor(DARK_TEXT[v] ? "#1B1830" : "#FFFFFF"); }
  const k = textScale(v);
  if (how === "new") {
    if (a) { a.setScale(0.1, 0.1, 1); game.tween(a, { scale: [1, 1, 1] }, 0.16, { ease: "back" }); }
    if (t) { t.setScale(0.1 * k, 0.1 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.16, { ease: "back" }); }
  } else if (how === "merge") {
    if (a) { a.setScale(1.22, 1.22, 1); game.tween(a, { scale: [1, 1, 1] }, 0.2, { ease: "back" }); }
    if (t) { t.setScale(1.22 * k, 1.22 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.2, { ease: "back" }); }
  } else if (t) t.setScale(k, k, 1);
  st.tiles[i] = { a, t, v };
}

function clearTile(tile) { if (!tile) return; if (tile.a) tile.a.destroy(); if (tile.t) tile.t.destroy(); }

function redrawAll(st, game) {
  for (const t of st.tiles) clearTile(t);
  st.tiles = new Array(N * N).fill(null);
  st.grid.forEach((v, i) => { if (v) spawnTile(st, game, i, v, "new"); });
}

function addRandom(st, game) {
  const empty = [];
  st.grid.forEach((v, i) => { if (!v) empty.push(i); });
  if (!empty.length) return -1;
  const i = empty[Math.floor(st.rng() * empty.length)];
  const v = st.rng() < 0.1 ? 4 : 2;
  st.grid[i] = v;
  if (game) spawnTile(st, game, i, v, "new");
  return i;
}

function setVars(st, game) {
  game.set("score", st.score);
  game.set("maxTile", maxOf(st.grid));
  game.set("moves", st.moves);
  game.set("undoLeft", st.undoLeft);
}

// ---------- a move ----------

function move(st, game, dir) {
  if (st.over) return false;
  if (game.time < st.busyUntil) { st.queued = dir; return false; }
  const res = slide(st.grid, dir);
  if (!res.moved) {
    // Nothing can go that way: the tiles lean a little and come back.
    const d = DIRS[dir];
    for (const t of st.tiles) if (t && t.a) { const p = t.a.position; game.tween(t.a, { position: [p[0] + d[1] * 0.08, p[1] - d[0] * 0.08, p[2]] }, 0.05, { then: () => game.tween(t.a, { position: p }, 0.1, { ease: "out" }) }); }
    game.sound("click", 0.2);
    return false;
  }
  st.undo = { grid: st.grid.slice(), score: st.score, moves: st.moves };
  const old = st.tiles;
  st.tiles = new Array(N * N).fill(null);
  const mergedAt = [], dead = [];
  // Moves come line by line in travel order, so a merge always finds its partner already in place.
  for (const m of res.moves) {
    const from = idx(m.from[0], m.from[1]), to = idx(m.to[0], m.to[1]);
    const tile = old[from];
    if (!tile) continue;
    const pos = [X(m.to[1]), Y(m.to[0]), 0];
    if (tile.a) game.tween(tile.a, { position: pos }, SLIDE, { ease: "out" });
    if (tile.t) game.tween(tile.t, { position: [pos[0], pos[1] - 0.02, 0.05] }, SLIDE, { ease: "out" });
    if (m.merge) {
      // Both tiles go; a new one pops in their place once they meet.
      dead.push(tile);
      if (st.tiles[to]) dead.push(st.tiles[to]);
      st.tiles[to] = null;
      mergedAt.push({ i: to, v: m.value });
    } else st.tiles[to] = tile;
  }
  st.grid = res.grid;
  st.score += res.gained;
  st.moves++;
  st.busyUntil = game.time + SLIDE + 0.02;
  game.wait(SLIDE, () => {
    for (const t of dead) clearTile(t);
    for (const m of mergedAt) {
      spawnTile(st, game, m.i, m.v, "merge");
      const r = Math.floor(m.i / N), c = m.i % N, at = [X(c), Y(r), 0.3];
      game.burst(at, { color: colorOf(m.v), color2: "#FFFFFF", count: m.v >= 128 ? 26 : 12, speed: m.v >= 128 ? 4 : 2.5, shape: m.v >= 128 ? "star" : "square", size: 0.12 });
      if (m.v >= 64) game.popText("+" + m.v, [at[0], at[1] + 0.5, 0.6], { color: "#FFFFFF", size: 0.42 });
    }
    addRandom(st, game);
    afterMove(st, game);
  });
  if (res.merges) {
    const top = Math.max(...mergedAt.map((m) => m.v));
    game.sound(res.merges >= 2 ? "combo" : top >= 128 ? "coin" : "pop", res.merges >= 2 ? 0.7 : 0.5);
    st.streak++;
    if (res.merges >= 2) game.popText(res.merges >= 3 ? "Triple merge!" : "Double merge!", [0, POP_Y, 0.6], { color: "#FFD86B", size: 0.62, rise: 0.35 });
    else if (st.streak > 0 && st.streak % 6 === 0) game.popText("Streak " + st.streak + "!", [0, POP_Y, 0.6], { color: "#9FE8C4", size: 0.6, rise: 0.35 });
    game.vibrate(res.merges >= 2 ? 25 : 10);
  } else { st.streak = 0; game.sound("whoosh", 0.18); }
  setVars(st, game);
  return true;
}

function afterMove(st, game) {
  const top = maxOf(st.grid);
  setVars(st, game);
  if (top > st.maxSeen) {
    st.maxSeen = top;
    if (top >= 128) {
      game.popText(top + "!", [0, POP_Y, 0.6], { color: colorOf(top), size: 0.9, life: 1.2, rise: 0.25 });
      game.flash(colorOf(top), 0.15); game.shake(0.12, 0.2);
      game.postPulse({ bloom: 0.9 }, 0.5);
    }
    if (top > Number(game.get("bestTile") || 0)) game.set("bestTile", top);
  }
  if (top >= 2048 && !st.won) {
    st.won = true;
    game.set("reached2048", true);
    game.sound("cheer", 0.9);
    for (let k = 0; k < 6; k++) game.wait(k * 0.12, () => game.burst([game.random(-3, 3), game.random(-3, 4), 0.6], { color: game.pick(["#A46BFF", "#F5C842", "#4FCF95", "#36B7DA"]), color2: "#FFFFFF", count: 30, speed: 5, shape: "star" }));
    // The card stops the game: not in a game feed, where the run goes on against the clock.
    if (!game.feed.mode) game.wait(0.6, () => game.showScreen("You made it"));
  }
  if (st.score > Number(game.get("bestScore") || 0)) { game.set("bestScore", st.score); st.newBest = true; }
  if (!canMove(st.grid)) gameOver(st, game);
}

function medal(top) {
  if (top >= 2048) return "🏆 Crown tile";
  if (top >= 1024) return "🥇 Gold medal";
  if (top >= 512) return "🥈 Silver medal";
  if (top >= 256) return "🥉 Bronze medal";
  return "Reach 256 for a medal";
}

function gameOver(st, game) {
  if (st.over) return;
  st.over = true;
  const top = maxOf(st.grid);
  game.set("newBest", !!st.newBest);
  game.set("resultTitle", st.won ? "What a run!" : "No more moves");
  game.set("resultMedal", medal(top));
  game.set("resultLine", "Biggest tile " + top + " · " + st.moves + " moves");
  game.sound("over", 0.7);
  game.shake(0.2, 0.35);
  if (game.setPost) game.setPost({ saturation: 0.45 });
  let k = 0;
  for (const t of st.tiles) if (t && t.a) { const a = t.a; game.wait(0.03 * k++, () => a.setOpacity(0.55)); }
  game.wait(1.2, () => game.showScreen("Results"));
}

// ---------- in a game feed ----------

/** The round's clock ran out: the score so far is the run's (the feed takes the Results screen). */
function timeUp(st, game) {
  if (st.over) return;
  st.over = true;
  const top = maxOf(st.grid);
  game.set("newBest", false);
  game.set("resultTitle", "Time!");
  game.set("resultMedal", medal(top));
  game.set("resultLine", "Biggest tile " + top + " · " + st.moves + " moves");
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}
/** A tap in a feed slides towards the side of the board it lands on (up and down swipes are the feed's). */
function tapDir(w) {
  const dx = w[0], dy = w[1] - BY;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "up" : "down");
}
/** The feed's preview card plays itself: the slide that leaves the most room and merges the most, rarely up. */
function demoStep(st, game, dt) {
  if (st.over || game.time < st.busyUntil) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  st.botWait = 0.3 + Math.random() * 0.2;
  let best = null, bestScore = -Infinity;
  for (const dir of ["down", "left", "right", "up"]) {
    const res = slide(st.grid, dir);
    if (!res.moved) continue;
    const empty = res.grid.filter((v) => !v).length;
    const corner = res.grid[idx(N - 1, 0)] === maxOf(res.grid) ? 3 : 0;
    const score = empty + res.merges * 1.5 + corner + (dir === "up" ? -6 : 0) + Math.random() * 1.5;
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  if (best) move(st, game, best);
}

behaviour("Double up", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rng = makeRng(st.seed);
    st.grid = new Array(N * N).fill(0);
    st.tiles = new Array(N * N).fill(null);
    st.score = 0; st.moves = 0; st.undo = null; st.undoLeft = 1; st.busyUntil = 0; st.queued = null;
    st.over = false; st.won = false; st.newBest = false; st.streak = 0; st.maxSeen = 2; st.down = null; st.fired = false;
    game.set("newBest", false); game.set("reached2048", false);
    // A game feed's run: a round against the clock, taps on a side of the board slide that way.
    st.clock = FEED_SECONDS; st.botWait = 0.6;
    if (game.feed.mode === "play") { game.set("timeLeft", FEED_SECONDS); game.set("tip", "Swipe sideways or tap a side of the board"); }
    frame(game);
    // Two tiles to start.
    game.wait(0.25, () => { addRandom(st, game); addRandom(st, game); setVars(st, game); game.sound("pop", 0.4); });
    setVars(st, game);
    me.undo = () => {
      if (st.over) return;
      if (!st.undo || st.undoLeft <= 0) {
        game.popText(st.undoLeft <= 0 ? "No undo left" : "Nothing to undo", [0, POP_Y, 0.6], { color: "#FFFFFF", size: 0.55, rise: 0.35 });
        game.sound("fail", 0.4);
        return;
      }
      st.grid = st.undo.grid; st.score = st.undo.score; st.moves = st.undo.moves; st.undo = null; st.undoLeft--;
      redrawAll(st, game); setVars(st, game);
      game.sound("whoosh", 0.6);
      game.popText("Undone", [0, POP_Y, 0.6], { color: "#9FC3FF", size: 0.6, rise: 0.35 });
    };
    // Hooks for the tests and the bot: the pure rules.
    st.core = { slide, canMove, maxOf, move: (dir) => move(st, game, dir) };
  },
  update(me, game, dt) {
    const st = this;
    if (game.feed.mode === "play" && !st.over) {
      st.clock -= dt;
      const shown = Math.max(0, Math.ceil(st.clock));
      if (shown !== game.get("timeLeft")) { game.set("timeLeft", shown); if (shown <= 5 && shown > 0) game.sound("click", 0.5); }
      if (st.clock <= 0) timeUp(st, game);
    }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (st.queued && game.time >= st.busyUntil) { const d = st.queued; st.queued = null; move(st, game, d); }
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode === "preview") return; this.down = p && p.world ? p.world : null; this.fired = false; },
    pointerMove(me, game, p) {
      const st = this;
      if (!st.down || st.fired || !p || !p.world) return;
      const dx = p.world[0] - st.down[0], dy = p.world[1] - st.down[1];
      if (Math.hypot(dx, dy) < 0.5) return;
      st.fired = true;
      move(st, game, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "up" : "down"));
    },
    pointerUp(me, game, p) {
      const st = this, down = st.down;
      st.down = null;
      // In a feed a tap slides towards its side of the board; a release the feed took (a vertical swipe) does nothing.
      if (game.feed.mode !== "play" || !down || st.fired || !p || p.cancelled || !p.world) return;
      if (Math.hypot(p.world[0] - down[0], p.world[1] - down[1]) < 0.4) move(st, game, tapDir(down));
    },
    keyDown(me, game, key) {
      const k = String(key);
      const dir = k === "ArrowLeft" || k === "a" ? "left" : k === "ArrowRight" || k === "d" ? "right" : k === "ArrowUp" || k === "w" ? "up" : k === "ArrowDown" || k === "s" ? "down" : "";
      if (dir) move(this, game, dir);
    },
  },
});

},
};
