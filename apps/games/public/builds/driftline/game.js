/* Drift Line: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_tz8k06i","name":"Drift Line","mode":"3d","start":"s_vhmg969","scenes":[{"id":"s_vhmg969","name":"Menu","mode":"3d","look":"sunny","objects":[{"id":"o_50m4nu7","name":"Camera","kind":"camera","parent":null,"position":[0,8.5,15.5],"rotation":[-27,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":false,"orthoHeight":8,"near":0.1,"far":80,"clearColor":"#6FC8FF","main":true},"about":"The play script puts the camera behind and above the car every frame."},{"id":"o_cnw9i40","name":"Sun light","kind":"light","parent":null,"position":[0,13,0],"rotation":[-52,35,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF4D6","intensity":2,"shadows":true}},{"id":"o_g2wh8eu","name":"Showroom deck","kind":"primitive","parent":null,"position":[0,-0.45,-1.2],"rotation":[0,0,0],"scale":[8,0.9,7],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#F4F1E6"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true},{"id":"o_hfv8lmb","name":"Showroom rock","kind":"primitive","parent":null,"position":[0,-3.6,-1.2],"rotation":[180,0,0],"scale":[8,5.4,7],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cone","material":{"color":"#8A6A4A"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true},{"id":"o_t4o49dc","name":"Showroom grass","kind":"primitive","parent":null,"position":[0,-0.92,-1.2],"rotation":[0,0,0],"scale":[8.3,0.1,7.3],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#5CC26A"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true},{"id":"o_lifrlg0","name":"Car 1 pad","kind":"primitive","parent":null,"position":[-1.55,0.05,0.6],"rotation":[0,0,0],"scale":[2.6,0.1,2.6],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#F2F3F5"},"castShadows":false,"receiveShadows":true},"about":"Red Dart: tap to drive or buy."},{"id":"o_kifo41h","name":"Car 1","kind":"model","parent":null,"position":[-1.55,0.1,0.6],"rotation":[0,200,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_0969g21","material":{},"castShadows":true,"receiveShadows":true},"about":"Red Dart."},{"id":"o_cqfzocl","name":"Car 1 label","kind":"text","parent":null,"position":[-1.55,1.9,1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"Red Dart","size":0.34,"color":"#FFFFFF","align":"center"},"ignoreTaps":true},{"id":"o_icrjmch","name":"Car 2 pad","kind":"primitive","parent":null,"position":[1.55,0.05,0.6],"rotation":[0,0,0],"scale":[2.6,0.1,2.6],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#F2F3F5"},"castShadows":false,"receiveShadows":true},"about":"Yellow Cab: tap to drive or buy."},{"id":"o_jkva9u0","name":"Car 2","kind":"model","parent":null,"position":[1.55,0.1,0.6],"rotation":[0,200,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_786op9a","material":{},"castShadows":true,"receiveShadows":true},"about":"Yellow Cab (● 120)."},{"id":"o_doanwsv","name":"Car 2 label","kind":"text","parent":null,"position":[1.55,1.9,1],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"● 120","size":0.34,"color":"#FFFFFF","align":"center"},"ignoreTaps":true},{"id":"o_4ed3nqn","name":"Car 3 pad","kind":"primitive","parent":null,"position":[-1.55,0.05,-2.6],"rotation":[0,0,0],"scale":[2.6,0.1,2.6],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#F2F3F5"},"castShadows":false,"receiveShadows":true},"about":"Patrol: tap to drive or buy."},{"id":"o_ka5skhh","name":"Car 3","kind":"model","parent":null,"position":[-1.55,0.1,-2.6],"rotation":[0,200,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_vfamrpy","material":{},"castShadows":true,"receiveShadows":true},"about":"Patrol (● 300)."},{"id":"o_ady1wdo","name":"Car 3 label","kind":"text","parent":null,"position":[-1.55,1.9,-2.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"● 300","size":0.34,"color":"#FFFFFF","align":"center"},"ignoreTaps":true},{"id":"o_khcf5ch","name":"Car 4 pad","kind":"primitive","parent":null,"position":[1.55,0.05,-2.6],"rotation":[0,0,0],"scale":[2.6,0.1,2.6],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#F2F3F5"},"castShadows":false,"receiveShadows":true},"about":"Bolt GT: tap to drive or buy."},{"id":"o_rnv22du","name":"Car 4","kind":"model","parent":null,"position":[1.55,0.1,-2.6],"rotation":[0,200,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_ke35mnl","material":{},"castShadows":true,"receiveShadows":true},"about":"Bolt GT (● 700)."},{"id":"o_p36xdpj","name":"Car 4 label","kind":"text","parent":null,"position":[1.55,1.9,-2.2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"text":{"text":"● 700","size":0.34,"color":"#FFFFFF","align":"center"},"ignoreTaps":true},{"id":"o_rklx60y","name":"Showroom tree","kind":"model","parent":null,"position":[3.2,0,-4],"rotation":[0,0,0],"scale":[0.8,0.8,0.8],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_8f72801","material":{},"castShadows":true,"receiveShadows":true},"about":"the cartoon tree model","ignoreTaps":true},{"id":"o_qkz633f","name":"Showroom keeper","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_hn5i88m","kind":"script","ref":"scr_nq7er0e","name":"Showroom","on":true,"settings":{}}],"about":"Runs the showroom (the Showroom script)."}],"rules":[{"id":"r_suxk10z","name":"Save","on":true,"when":[{"type":"varChanged","params":{"name":"saveTick"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"Whenever the game script says so (a run ended, something was bought), save on the device."},{"id":"r_ufhpdt4","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_xlbqlcr"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#6FC8FF","horizon":"#E2F6FF","fog":true,"fogColor":"#CDEEFF","fogStart":22,"fogEnd":70,"ambient":"#9FB8D6","sun":"#FFF4E0","sunIntensity":1.6,"shadows":true,"exposure":1.05},"post":{"enabled":true,"bloom":0.2,"bloomThreshold":0.85,"vignette":0.18,"saturation":1.12,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.15},"about":"The showroom: four cars on pads. Tap one to drive it or buy it."},{"id":"s_7bc607b","name":"Play","mode":"3d","look":"sunny","objects":[{"id":"o_ayb0am6","name":"Camera","kind":"camera","parent":null,"position":[0,16,-13],"rotation":[-25,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":58,"ortho":false,"orthoHeight":8,"near":0.1,"far":140,"clearColor":"#6FC8FF","main":true},"about":"The play script puts the camera behind and above the car every frame."},{"id":"o_0zse4ki","name":"Sun light","kind":"light","parent":null,"position":[0,13,0],"rotation":[-52,35,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF4D6","intensity":2,"shadows":true}},{"id":"o_lszijh3","name":"Road","kind":"primitive","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3B404D"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true,"about":"Template: a road slab (the script stretches it along the straight)."},{"id":"o_23si0sc","name":"Kerb","kind":"primitive","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#F4F1E6"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true,"about":"Template: the white kerb along a road edge."},{"id":"o_5dkw4lm","name":"Road line","kind":"primitive","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FFD23C"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true,"about":"Template: the yellow line down the middle."},{"id":"o_laoymll","name":"Pillar","kind":"primitive","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#7C8AA5"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true,"about":"Template: the pillar under each corner."},{"id":"o_wqu5n37","name":"Coin","kind":"primitive","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[0.6,0.12,0.6],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#FFC21A","emissive":"#7A5200"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true,"about":"Template: a coin on the road."},{"id":"o_neeyyvk","name":"Island","kind":"group","parent":null,"position":[0,-200,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"about":"Template: a floating island with a tree, off to the side of the road."},{"id":"o_u26dd7z","name":"Island grass","kind":"primitive","parent":"o_neeyyvk","position":[0,0,0],"rotation":[0,0,0],"scale":[4,0.7,4],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cylinder","material":{"color":"#5CC26A"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true},{"id":"o_50do0k8","name":"Island rock","kind":"primitive","parent":"o_neeyyvk","position":[0,-1.9,0],"rotation":[180,0,0],"scale":[4,3.2,4],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"cone","material":{"color":"#8A6A4A"},"castShadows":false,"receiveShadows":true},"ignoreTaps":true},{"id":"o_tm0y5wd","name":"Island tree","kind":"model","parent":"o_neeyyvk","position":[0.4,0.35,0.3],"rotation":[0,0,0],"scale":[0.65,0.65,0.65],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_8f72801","material":{},"castShadows":true,"receiveShadows":true},"about":"the cartoon tree model","ignoreTaps":true},{"id":"o_asqk0fq","name":"Car","kind":"group","parent":null,"position":[0,0,-4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"about":"Your car: the Drift Line script drives it and shows the one picked in the showroom."},{"id":"o_o2bex7y","name":"Car body 1","kind":"model","parent":"o_asqk0fq","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_0969g21","material":{},"castShadows":true,"receiveShadows":true},"about":"Red Dart (shown when picked).","ignoreTaps":true},{"id":"o_9t1wf6h","name":"Car body 2","kind":"model","parent":"o_asqk0fq","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"asset":"a_786op9a","material":{},"castShadows":true,"receiveShadows":true},"about":"Yellow Cab (shown when picked).","ignoreTaps":true},{"id":"o_cyjruta","name":"Car body 3","kind":"model","parent":"o_asqk0fq","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"asset":"a_vfamrpy","material":{},"castShadows":true,"receiveShadows":true},"about":"Patrol (shown when picked).","ignoreTaps":true},{"id":"o_3qitb6c","name":"Car body 4","kind":"model","parent":"o_asqk0fq","position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":false,"tags":[],"behaviours":[],"render":{"asset":"a_ke35mnl","material":{},"castShadows":true,"receiveShadows":true},"about":"Bolt GT (shown when picked).","ignoreTaps":true},{"id":"o_yzu5nsm","name":"Start arch","kind":"model","parent":null,"position":[3.54,0,-0.46],"rotation":[0,45,0],"scale":[0.6067094932191291,0.6067094932191291,0.6067094932191291],"visible":true,"tags":[],"behaviours":[],"render":{"asset":"a_ilp05l4","material":{},"castShadows":true,"receiveShadows":true},"about":"The start arch over the first straight.","ignoreTaps":true},{"id":"o_iycl3pw","name":"Road builder","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_der9xub","kind":"script","ref":"scr_8bh24f2","name":"Drift Line","on":true,"settings":{}}],"about":"Runs the drive: the Drift Line script."}],"rules":[{"id":"r_0yex4uf","name":"Save","on":true,"when":[{"type":"varChanged","params":{"name":"saveTick"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"Whenever the game script says so (a run ended, something was bought), save on the device."}],"hud":["sc_320ofhi"],"gravity":0,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#6FC8FF","horizon":"#E2F6FF","fog":true,"fogColor":"#CDEEFF","fogStart":22,"fogEnd":70,"ambient":"#9FB8D6","sun":"#FFF4E0","sunIntensity":1.6,"shadows":true,"exposure":1.05},"post":{"enabled":true,"bloom":0.2,"bloomThreshold":0.85,"vignette":0.18,"saturation":1.12,"contrast":1.04,"brightness":1,"fringing":0,"sharpen":0.15},"about":"The sky road. The Drift Line script lays the road ahead and drives the car."}],"screens":[{"id":"sc_320ofhi","name":"Drift HUD","kind":"hud","elements":[{"id":"e_mxp3ssx","type":"text","text":"● {runCoins}","anchor":"top","align":"left","size":"normal","color":"#FFD23C"},{"id":"e_6g03ox6","type":"text","text":"{score} m","anchor":"top","align":"center","size":"huge","color":"#FFFFFF"},{"id":"e_9it4uk3","type":"button","text":"II","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]},{"id":"e_cb21x0b","type":"text","text":"{bestText}","anchor":"top","align":"center","size":"small","color":"#FFFFFF"},{"id":"e_aqyh9wm","type":"text","text":"HOLD to steer right","anchor":"bottom","size":"normal","color":"#FFFFFF","showWhen":{"name":"hint","op":"eq","value":true}},{"id":"e_6lkabhc","type":"text","text":"LET GO to steer left","anchor":"bottom","size":"normal","color":"#FFFFFF","showWhen":{"name":"hint","op":"eq","value":true}},{"id":"e_mqe21ls","type":"text","text":"{speedText}","anchor":"bottom","align":"right","size":"small","color":"#FFFFFF"}],"pausesGame":false},{"id":"sc_llkf83v","name":"Pause","kind":"overlay","elements":[{"id":"e_8lzktc4","type":"text","text":"Paused","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_ane1hii","type":"button","text":"Resume","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_ry8lwyb","type":"button","text":"Restart","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_0ao4rrf","type":"button","text":"Showroom","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(20,40,70,0.86)","pausesGame":true},{"id":"sc_kx9c6c4","name":"Results","kind":"overlay","elements":[{"id":"e_3xczrrs","type":"text","text":"{resultTitle}","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_itfxks7","type":"text","text":"{resultStars}","anchor":"center","size":"big","color":"#FFD23C"},{"id":"e_lmk4wpb","type":"text","text":"{resultLine1}","anchor":"center","size":"big","color":"#FFD23C"},{"id":"e_dgmknj8","type":"text","text":"NEW BEST!","anchor":"center","size":"normal","color":"#FFD23C","showWhen":{"name":"newBest","op":"eq","value":true}},{"id":"e_z138r3g","type":"text","text":"{resultLine2}","anchor":"center","size":"small","color":"#DCEFFF"},{"id":"e_w70gthj","type":"spacer","anchor":"center"},{"id":"e_6mzddk9","type":"button","text":"Play again","anchor":"center","size":"big","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_iw31qkh","type":"button","text":"Showroom","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(20,40,70,0.86)","pausesGame":false},{"id":"sc_xlbqlcr","name":"Menu screen","kind":"hud","elements":[{"id":"e_ed2y5vm","type":"text","text":"DRIFT LINE","anchor":"top","size":"huge","color":"#FFFFFF"},{"id":"e_hu9ebtg","type":"text","text":"One finger. Endless corners.","anchor":"top","color":"#FFF1B0"},{"id":"e_l7pfssm","type":"text","text":"● {coins} · best {best} m","anchor":"top","size":"small","color":"#FFD23C"},{"id":"e_hfzook7","type":"text","text":"Hold to steer right, let go to steer left. Stay on the road! Tap a car to drive or buy it.","anchor":"bottom","size":"small","color":"#FFFFFF"},{"id":"e_mzutvhm","type":"button","text":"Drive ▶ {carName}","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]}],"pausesGame":false}],"variables":[{"name":"saveTick","type":"number","value":0,"saved":false},{"name":"resultTitle","type":"string","value":"","saved":false},{"name":"resultStars","type":"string","value":"","saved":false},{"name":"resultLine1","type":"string","value":"","saved":false},{"name":"resultLine2","type":"string","value":"","saved":false},{"name":"won","type":"boolean","value":false,"saved":false},{"name":"newBest","type":"boolean","value":false,"saved":false},{"name":"coins","type":"number","value":0,"saved":true},{"name":"best","type":"number","value":0,"saved":true},{"name":"garage","type":"string","value":"{}","saved":true},{"name":"score","type":"number","value":0,"saved":false},{"name":"runCoins","type":"number","value":0,"saved":false},{"name":"hint","type":"boolean","value":true,"saved":false},{"name":"speedText","type":"string","value":"","saved":false},{"name":"bestText","type":"string","value":"","saved":false},{"name":"carName","type":"string","value":"","saved":false}],"assets":[{"id":"a_0969g21","name":"Red car","kind":"model","source":"library","bytes":86180,"meta":{"pack":"veh-car-red-3d","animated":false,"url":"library/models/veh-car-red.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"},{"id":"a_786op9a","name":"Taxi","kind":"model","source":"library","bytes":97960,"meta":{"pack":"veh-taxi-3d","animated":false,"url":"library/models/veh-taxi.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"},{"id":"a_vfamrpy","name":"Police car","kind":"model","source":"library","bytes":106912,"meta":{"pack":"veh-police-3d","animated":false,"url":"library/models/veh-police.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"},{"id":"a_ke35mnl","name":"Race car","kind":"model","source":"library","bytes":66096,"meta":{"pack":"veh-race-car-3d","animated":false,"url":"library/models/veh-race-car.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"},{"id":"a_ilp05l4","name":"Start / finish arch","kind":"model","source":"library","bytes":217036,"meta":{"pack":"track-finish-3d","animated":false,"url":"library/models/track-finish.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"},{"id":"a_8f72801","name":"Cartoon tree","kind":"model","source":"library","bytes":579648,"meta":{"pack":"tree","animated":false,"url":"library/models/tree.glb","generated":"higgsfield"},"createdAt":1796690907977,"mime":"model/gltf-binary"}],"scripts":[{"id":"scr_8bh24f2","name":"Drift Line","from":"developer","lang":"js","source":"// Drift Line: lays a zig-zag road over the void ahead of the car, drives the car (hold = up-right,\n// let go = up-left; the heading turns fast, the slide follows slowly), drops it when it leaves the\n// road, and counts metres and coins.\nconst W = 4.2, V0 = 7, VMAX = 14, RAMP = 70;\nconst MEDALS = [150,400,800];\nconst S2 = Math.SQRT1_2;\nconst CARS = [{\"name\":\"Red Dart\",\"model\":\"veh-car-red-3d\",\"cost\":0,\"turn\":400,\"grip\":6.5},{\"name\":\"Yellow Cab\",\"model\":\"veh-taxi-3d\",\"cost\":120,\"turn\":440,\"grip\":7.5},{\"name\":\"Patrol\",\"model\":\"veh-police-3d\",\"cost\":300,\"turn\":480,\"grip\":8.5},{\"name\":\"Bolt GT\",\"model\":\"veh-race-car-3d\",\"cost\":700,\"turn\":540,\"grip\":10}];\nfunction readCars(game) {\n  let d = null;\n  try { d = JSON.parse(String(game.get(\"garage\") || \"{}\")); } catch (e) { d = null; }\n  if (!d || typeof d !== \"object\") d = {};\n  d.owned = Array.isArray(d.owned) ? d.owned.map(Number).filter((i) => i >= 0 && i < CARS.length) : [];\n  if (!d.owned.includes(0)) d.owned.unshift(0);\n  d.pick = d.owned.includes(Number(d.pick)) ? Number(d.pick) : 0;\n  return d;\n}\n\nfunction saveNow(game) { game.set(\"saveTick\", Number(game.get(\"saveTick\") || 0) + 1); }\nfunction medalLine(n) { return [\"☆☆☆ no medal yet\", \"★☆☆ Bronze\", \"★★☆ Silver\", \"★★★ Gold\"][Math.max(0, Math.min(3, n))]; }\n\n/** Held = 1 (up-right on screen: the camera looks along +z, so that is -x), let go = -1 (up-left). */\nfunction dirFor(side) { return side > 0 ? [-S2, S2] : [S2, S2]; }\nfunction yawFor(side) { return side > 0 ? -45 : 45; }\n\nbehaviour(\"Drift Line\", {\n  start(me, game) {\n    const st = this;\n    const d = readCars(game);\n    st.carNo = d.pick; st.spec = CARS[st.carNo];\n    st.segs = []; st.n = 0;\n    st.x = 0; st.y = 0; st.z = 0; st.side = -1; st.yaw = 45; st.velYaw = 45; st.v = 0; st.vy = 0; st.spin = 0;\n    st.dist = 0; st.coins = 0; st.turns = 0; st.segNo = 0; st.combo = 0;\n    st.wait = 1.0; st.over = false; st.falling = false; st.fingers = 0; st.smokeT = 0; st.t = 0;\n    st.best = Number(game.get(\"best\") || 0); st.bestShown = st.best <= 0;\n    while (st.segs.length < 12) addSeg(st, game);\n    const first = st.segs[0];\n    st.x = first.a[0] + first.d[0] * 3; st.z = first.a[1] + first.d[1] * 3;\n    st.car = game.find(\"Car\");\n    for (let i = 0; i < CARS.length; i++) { const b = game.find(\"Car body \" + (i + 1)); if (b) { if (i === st.carNo) b.show(); else b.hide(); } }\n    st.cam = game.camera; st.camX = st.x;\n    game.set(\"score\", 0); game.set(\"runCoins\", 0); game.set(\"hint\", true); game.set(\"speedText\", \"\");\n    game.set(\"bestText\", st.best > 0 ? \"Best \" + st.best + \" m\" : \"\");\n    game.set(\"won\", false); game.set(\"newBest\", false);\n    game.sound(\"whistle\", 0.4);\n    draw(st, game, 0);\n  },\n  update(me, game, dt) { tick(this, game, dt); },\n  on: {\n    fingerDown(me, game, p) { this.fingers = Math.max(1, p.fingers || 1); },\n    fingerUp(me, game, p) { this.fingers = p.fingers || 0; },\n  },\n});\n\nfunction held(st, game) {\n  if (game.feed && game.feed.mode === \"preview\") return demoHold(st);\n  const k = game.input && game.input.keys;\n  return st.fingers > 0 || !!(k && k.has && (k.has(\" \") || k.has(\"ArrowRight\") || k.has(\"d\")));\n}\n\n/** The feed's preview card drives itself: held for the up-right straights, let go for the up-left ones, turning a little before each corner. */\nfunction demoHold(st) {\n  let cur = null, t = 0;\n  for (const s of st.segs) {\n    const rx = st.x - s.a[0], rz = st.z - s.a[1];\n    const tt = rx * s.d[0] + rz * s.d[1], p = rx * s.d[1] - rz * s.d[0];\n    if (tt >= -W / 2 && tt <= s.L + W / 2 && Math.abs(p) <= W / 2 + 0.3) { cur = s; t = tt; if (s.n >= st.segNo) break; }\n  }\n  if (!cur) return st.side > 0;\n  const next = st.segs.find((s) => s.n === cur.n + 1);\n  return (next && t > cur.L - st.v * 0.16 ? next.side : cur.side) > 0;\n}\n\n/** One more straight at the end of the road, at right angles to the last one. */\nfunction addSeg(st, game) {\n  const prev = st.segs[st.segs.length - 1];\n  const side = prev ? -prev.side : -1;\n  const n = st.n++;\n  const a = prev ? [prev.a[0] + prev.d[0] * prev.L, prev.a[1] + prev.d[1] * prev.L] : [0, -4];\n  const hard = Math.min(1, n / 70);\n  const L = n === 0 ? 16 : Math.round((3 + game.random(0, 1) * (8 - 3.5 * hard) + (1 - hard) * 2) * 2) / 2;\n  const d = dirFor(side), yaw = yawFor(side), px = d[1], pz = -d[0];\n  const g = { n, a, d, L, side, yaw, s0: prev ? prev.s0 + prev.L : 0, art: [], coins: [] };\n  const at = (t, off, y) => [a[0] + d[0] * t + px * off, y, a[1] + d[1] * t + pz * off];\n  const put = (name, p, sx, sy, sz, ry) => { const o = game.spawn(name, p); if (o) { o.setScale(sx, sy, sz); o.setRotation(0, ry, 0); g.art.push(o); } return o; };\n  put(\"Road\", at(L / 2, 0, -0.35), W, 0.7, L + W, yaw);\n  put(\"Kerb\", at(L / 2, W / 2 - 0.1, 0.05), 0.22, 0.14, L + W, yaw);\n  put(\"Kerb\", at(L / 2, -W / 2 + 0.1, 0.05), 0.22, 0.14, L + W, yaw);\n  if (L > W) put(\"Road line\", at(L / 2, 0, 0.012), 0.14, 0.02, L - W * 0.6, yaw);\n  put(\"Pillar\", at(0, 0, -6.5), 1.1, 11.5, 1.1, 0);\n  // Coins down the middle of the straight.\n  if (n > 0 && game.chance(0.55)) {\n    const c = 1 + Math.floor(game.random(0, 3));\n    for (let i = 0; i < c; i++) {\n      const t = L / 2 + (i - (c - 1) / 2) * 1.3;\n      if (t < 0.6 || t > L - 0.6) continue;\n      const o = game.spawn(\"Coin\", at(t, 0, 0.75));\n      g.coins.push({ x: at(t, 0, 0)[0], z: at(t, 0, 0)[2], art: o, taken: false });\n    }\n  }\n  // Now and then a floating island off to the side.\n  if (n > 1 && game.chance(0.35)) {\n    const off = (game.chance(0.5) ? 1 : -1) * (W / 2 + 4 + game.random(0, 4));\n    const o = game.spawn(\"Island\", at(L / 2, off, -2.5 - game.random(0, 3)));\n    if (o) { o.setRotation(0, game.random(0, 360), 0); g.art.push(o); }\n  }\n  st.segs.push(g);\n  return g;\n}\n\n/** The straight the point is on (with a little give at the edges), or null. */\nfunction onRoad(st, x, z) {\n  const half = W / 2 + 0.25;\n  for (const g of st.segs) {\n    const rx = x - g.a[0], rz = z - g.a[1];\n    const t = rx * g.d[0] + rz * g.d[1], p = rx * g.d[1] - rz * g.d[0];\n    if (t >= -W / 2 && t <= g.L + W / 2 && Math.abs(p) <= half) return g;\n  }\n  return null;\n}\n\nfunction endRun(st, game) {\n  if (st.over) return;\n  st.over = true;\n  const dist = Math.floor(st.dist);\n  const better = dist > st.best;\n  if (better) game.set(\"best\", dist);\n  game.set(\"coins\", Number(game.get(\"coins\") || 0) + st.coins);\n  saveNow(game);\n  const medal = dist >= MEDALS[2] ? 3 : dist >= MEDALS[1] ? 2 : dist >= MEDALS[0] ? 1 : 0;\n  game.set(\"won\", medal > 0); game.set(\"newBest\", better && dist > 0);\n  game.set(\"resultTitle\", \"Off the road!\");\n  game.set(\"resultStars\", medalLine(medal));\n  game.set(\"resultLine1\", dist + \" m · \" + st.turns + \" corners · +\" + st.coins + \" coins\");\n  const next = MEDALS.find((m) => m > dist);\n  game.set(\"resultLine2\", \"Best \" + Math.max(dist, st.best) + \" m\" + (next ? \" · next medal at \" + next + \" m\" : \"\"));\n  game.wait(0.5, () => game.showScreen(\"Results\"));\n}\n\nfunction tick(st, game, dt) {\n  st.t += dt;\n  const hold = held(st, game);\n  if (st.wait > 0) {\n    st.wait -= dt;\n    if (st.wait <= 0) { game.popText(\"GO!\", [st.x, 2, st.z + 3], { color: \"#FFFFFF\", size: 1.4, life: 0.8 }); game.sound(\"select\", 0.6); }\n  } else if (!st.over) {\n    if (st.t > 4) game.set(\"hint\", false);\n    const side = hold ? 1 : -1;\n    if (side !== st.side && !st.falling) { st.side = side; game.sound(\"whoosh\", 0.3); game.vibrate(8); }\n    if (!st.falling) {\n      const turn = st.spec.turn * dt, target = yawFor(st.side);\n      st.yaw += Math.max(-turn, Math.min(turn, target - st.yaw));\n      st.velYaw += (st.yaw - st.velYaw) * Math.min(1, st.spec.grip * dt);\n      const vt = Math.min(VMAX, V0 + st.dist / RAMP);\n      st.v += (vt - st.v) * Math.min(1, dt * 1.5);\n    }\n    const r = st.velYaw * Math.PI / 180;\n    st.x += Math.sin(r) * st.v * dt; st.z += Math.cos(r) * st.v * dt;\n    if (!st.falling) {\n      const g = onRoad(st, st.x, st.z);\n      if (!g) {\n        st.falling = true; st.vy = 1.5;\n        game.sound(\"fail\", 0.8); game.shake(0.3, 0.4); game.vibrate(80);\n        game.burst([st.x, 0, st.z], { color: \"#D9D9D9\", color2: \"#FFFFFF\", count: 20, speed: 3 });\n      } else {\n        const t = (st.x - g.a[0]) * g.d[0] + (st.z - g.a[1]) * g.d[1];\n        st.dist = Math.max(st.dist, g.s0 + Math.max(0, Math.min(g.L, t)));\n        if (g.n > st.segNo) {\n          st.segNo = g.n; st.turns++;\n          const slide = Math.abs(st.yaw - st.velYaw);\n          if (slide > 18) { st.combo++; if (st.combo >= 3) game.popText(\"DRIFT ×\" + st.combo, [st.x, 2.2, st.z], { color: \"#FFD23C\", size: 0.9 }); }\n          else st.combo = 0;\n        }\n        for (const c of g.coins) {\n          if (c.taken) continue;\n          const dx = c.x - st.x, dz = c.z - st.z;\n          if (dx * dx + dz * dz > 1.3 * 1.3) continue;\n          c.taken = true; st.coins++;\n          if (c.art) c.art.destroy();\n          game.sound(\"coin\", 0.5);\n          game.burst([c.x, 0.8, c.z], { color: \"#FFD23C\", color2: \"#FFFFFF\", count: 10, speed: 2.5, shape: \"star\" });\n          if (st.coins % 5 === 0) game.popText(\"+\" + st.coins, [c.x, 1.8, c.z], { color: \"#FFE066\", size: 0.8 });\n        }\n        if (!st.bestShown && st.dist > st.best) { st.bestShown = true; game.popText(\"NEW BEST!\", [st.x, 2.5, st.z + 2], { color: \"#FFD23C\", size: 1.1 }); game.sound(\"cheer\", 0.6); }\n      }\n    } else {\n      st.vy -= 24 * dt; st.y += st.vy * dt; st.spin += dt * 160; st.v *= Math.max(0, 1 - dt * 0.6);\n      if (st.y < -6) endRun(st, game);\n    }\n    // Tyre smoke while sliding.\n    st.smokeT -= dt;\n    if (!st.falling && Math.abs(st.yaw - st.velYaw) > 10 && st.smokeT <= 0) {\n      st.smokeT = 0.045;\n      const yr = st.yaw * Math.PI / 180, bx = -Math.sin(yr) * 1.2, bz = -Math.cos(yr) * 1.2;\n      game.burst([st.x + bx, 0.25, st.z + bz], { color: \"#EDEDED\", color2: \"#BDBDBD\", count: 3, speed: 0.9, size: 0.5, life: 0.7, gravity: -0.5 });\n    }\n    game.set(\"score\", Math.floor(st.dist));\n    game.set(\"runCoins\", st.coins);\n    game.set(\"speedText\", Math.round(st.v * 3.6) + \" km/h\");\n  }\n  // Road ahead and behind.\n  while (st.segs[st.segs.length - 1].s0 < st.dist + 70) addSeg(st, game);\n  while (st.segs.length > 4 && st.segs[0].s0 + st.segs[0].L < st.dist - 25) {\n    const g = st.segs.shift();\n    for (const o of g.art) if (o) o.destroy();\n    for (const c of g.coins) if (c.art && !c.taken) c.art.destroy();\n  }\n  draw(st, game, dt);\n}\n\nfunction draw(st, game, dt) {\n  if (st.car) {\n    st.car.setPosition(st.x, st.y, st.z);\n    const roll = Math.max(-12, Math.min(12, (st.yaw - st.velYaw) * 0.25));\n    st.car.setRotation(st.falling ? st.spin * 0.4 : 0, st.yaw, st.falling ? st.spin : roll);\n  }\n  // Coins spin.\n  for (const g of st.segs) for (const c of g.coins) if (c.art && !c.taken) c.art.setRotation(90, st.t * 180, 0);\n  // The camera leads a little the way the car is sliding, so the next corner is in view.\n  const lead = st.falling ? 0 : Math.sin(st.velYaw * Math.PI / 180) * st.v * 0.2;\n  st.camX += (st.x + lead - st.camX) * Math.min(1, (dt || 1) * 4);\n  if (st.cam) {\n    const cy = st.falling ? 0 : st.y;\n    st.cam.setPosition(st.camX, 16 + cy * 0.3, st.z - 9);\n    st.cam.faceTowards([st.camX, cy * 0.5, st.z + 5]);\n  }\n}\n","settings":[],"createdAt":1796690907976,"updatedAt":1796690907976,"steps":["Lay a zig-zag road of straights at right angles, floating over the sky, ahead of the car (and clear it away behind).","The car always drives: hold anywhere to head up-right, let go to head up-left. It turns fast, the slide follows slowly (tyre smoke).","Leave the road and the car falls: the run is over. Metres and coins count; the road speeds up and the straights get shorter."]},{"id":"scr_nq7er0e","name":"Showroom","from":"developer","lang":"js","source":"// Showroom: four cars on pads. Tap one you own to drive it, or buy it with coins.\nconst CARS = [{\"name\":\"Red Dart\",\"model\":\"veh-car-red-3d\",\"cost\":0,\"turn\":400,\"grip\":6.5},{\"name\":\"Yellow Cab\",\"model\":\"veh-taxi-3d\",\"cost\":120,\"turn\":440,\"grip\":7.5},{\"name\":\"Patrol\",\"model\":\"veh-police-3d\",\"cost\":300,\"turn\":480,\"grip\":8.5},{\"name\":\"Bolt GT\",\"model\":\"veh-race-car-3d\",\"cost\":700,\"turn\":540,\"grip\":10}];\nfunction readCars(game) {\n  let d = null;\n  try { d = JSON.parse(String(game.get(\"garage\") || \"{}\")); } catch (e) { d = null; }\n  if (!d || typeof d !== \"object\") d = {};\n  d.owned = Array.isArray(d.owned) ? d.owned.map(Number).filter((i) => i >= 0 && i < CARS.length) : [];\n  if (!d.owned.includes(0)) d.owned.unshift(0);\n  d.pick = d.owned.includes(Number(d.pick)) ? Number(d.pick) : 0;\n  return d;\n}\n\nfunction saveNow(game) { game.set(\"saveTick\", Number(game.get(\"saveTick\") || 0) + 1); }\nfunction medalLine(n) { return [\"☆☆☆ no medal yet\", \"★☆☆ Bronze\", \"★★☆ Silver\", \"★★★ Gold\"][Math.max(0, Math.min(3, n))]; }\n\nbehaviour(\"Showroom\", {\n  start(me, game) { this.t = 0; render(game); },\n  update(me, game, dt) {\n    this.t += dt;\n    const d = readCars(game);\n    const car = game.find(\"Car \" + (d.pick + 1));\n    if (car) car.setRotation(0, 200 + Math.sin(this.t * 1.2) * 25, 0);\n  },\n  on: {\n    tapAnywhere(me, game, tapped) {\n      if (!tapped) return;\n      const m = /^Car (\\d)/.exec(tapped.name);\n      if (m) choose(game, Number(m[1]) - 1);\n    },\n  },\n});\n\nfunction render(game) {\n  const d = readCars(game), coins = Number(game.get(\"coins\") || 0);\n  CARS.forEach((c, i) => {\n    const owned = d.owned.includes(i), on = d.pick === i;\n    const pad = game.find(\"Car \" + (i + 1) + \" pad\");\n    if (pad) pad.setColor(on ? \"#FFD23C\" : owned ? \"#F2F3F5\" : coins >= c.cost ? \"#7CD992\" : \"#5B6478\");\n    const label = game.find(\"Car \" + (i + 1) + \" label\");\n    if (label) label.setText(on ? \"✓ \" + c.name : owned ? c.name : \"● \" + c.cost);\n  });\n  game.set(\"carName\", CARS[d.pick].name);\n}\n\nfunction choose(game, i) {\n  const d = readCars(game), c = CARS[i];\n  if (!c) return;\n  const pad = game.find(\"Car \" + (i + 1) + \" pad\");\n  const at = pad ? [pad.x, pad.y + 2.2, pad.z] : [0, 2, 0];\n  if (!d.owned.includes(i)) {\n    const coins = Number(game.get(\"coins\") || 0);\n    if (coins < c.cost) {\n      game.sound(\"fail\", 0.45); game.vibrate(20);\n      game.popText(\"Need \" + (c.cost - coins) + \" more\", at, { color: \"#FF9A8F\", size: 0.5 });\n      return;\n    }\n    game.set(\"coins\", coins - c.cost);\n    d.owned.push(i);\n    game.sound(\"combo\", 0.8);\n    game.burst(at, { color: \"#FFD23C\", color2: \"#FFFFFF\", count: 30, speed: 4, shape: \"star\" });\n    game.popText(c.name + \"!\", at, { color: \"#FFE066\", size: 0.7 });\n  } else game.sound(\"select\", 0.6);\n  d.pick = i;\n  game.set(\"garage\", JSON.stringify(d));\n  saveNow(game);\n  render(game);\n}\n","settings":[],"createdAt":1796690907976,"updatedAt":1796690907976,"steps":["Show which cars you own and their prices.","Tap a car you own to drive it; tap one you can afford to buy it."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"arcade","primary":"#FF4D5E","accent":"#FFD23C","text":"#FFFFFF","panel":"rgba(20,40,70,0.9)"},"feed":{"play":{"scene":"Play"},"preview":{"scene":"Play","autoplay":"none"},"results":{"screens":["Results"]},"score":"score","length":"short","moods":["quick-reflex","rhythm"],"category":"timing","palette":["#6FC8FF","#E2F6FF","#FF4D5E","#14284A","#FFD23C","#FFFFFF"]}},"createdAt":1796690907976,"updatedAt":1796690907976,"example":"driftline"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{"a_0969g21":"assets/a_0969g21.glb","a_786op9a":"assets/a_786op9a.glb","a_vfamrpy":"assets/a_vfamrpy.glb","a_ke35mnl":"assets/a_ke35mnl.glb","a_ilp05l4":"assets/a_ilp05l4.glb","a_8f72801":"assets/a_8f72801.glb"}};
window.__MMINER_SCRIPTS__ = {
"scr_8bh24f2": function (behaviour, libs) {"use strict";
// Drift Line: lays a zig-zag road over the void ahead of the car, drives the car (hold = up-right,
// let go = up-left; the heading turns fast, the slide follows slowly), drops it when it leaves the
// road, and counts metres and coins.
const W = 4.2, V0 = 7, VMAX = 14, RAMP = 70;
const MEDALS = [150,400,800];
const S2 = Math.SQRT1_2;
const CARS = [{"name":"Red Dart","model":"veh-car-red-3d","cost":0,"turn":400,"grip":6.5},{"name":"Yellow Cab","model":"veh-taxi-3d","cost":120,"turn":440,"grip":7.5},{"name":"Patrol","model":"veh-police-3d","cost":300,"turn":480,"grip":8.5},{"name":"Bolt GT","model":"veh-race-car-3d","cost":700,"turn":540,"grip":10}];
function readCars(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("garage") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.owned = Array.isArray(d.owned) ? d.owned.map(Number).filter((i) => i >= 0 && i < CARS.length) : [];
  if (!d.owned.includes(0)) d.owned.unshift(0);
  d.pick = d.owned.includes(Number(d.pick)) ? Number(d.pick) : 0;
  return d;
}

function saveNow(game) { game.set("saveTick", Number(game.get("saveTick") || 0) + 1); }
function medalLine(n) { return ["☆☆☆ no medal yet", "★☆☆ Bronze", "★★☆ Silver", "★★★ Gold"][Math.max(0, Math.min(3, n))]; }

/** Held = 1 (up-right on screen: the camera looks along +z, so that is -x), let go = -1 (up-left). */
function dirFor(side) { return side > 0 ? [-S2, S2] : [S2, S2]; }
function yawFor(side) { return side > 0 ? -45 : 45; }

behaviour("Drift Line", {
  start(me, game) {
    const st = this;
    const d = readCars(game);
    st.carNo = d.pick; st.spec = CARS[st.carNo];
    st.segs = []; st.n = 0;
    st.x = 0; st.y = 0; st.z = 0; st.side = -1; st.yaw = 45; st.velYaw = 45; st.v = 0; st.vy = 0; st.spin = 0;
    st.dist = 0; st.coins = 0; st.turns = 0; st.segNo = 0; st.combo = 0;
    st.wait = 1.0; st.over = false; st.falling = false; st.fingers = 0; st.smokeT = 0; st.t = 0;
    st.best = Number(game.get("best") || 0); st.bestShown = st.best <= 0;
    while (st.segs.length < 12) addSeg(st, game);
    const first = st.segs[0];
    st.x = first.a[0] + first.d[0] * 3; st.z = first.a[1] + first.d[1] * 3;
    st.car = game.find("Car");
    for (let i = 0; i < CARS.length; i++) { const b = game.find("Car body " + (i + 1)); if (b) { if (i === st.carNo) b.show(); else b.hide(); } }
    st.cam = game.camera; st.camX = st.x;
    game.set("score", 0); game.set("runCoins", 0); game.set("hint", true); game.set("speedText", "");
    game.set("bestText", st.best > 0 ? "Best " + st.best + " m" : "");
    game.set("won", false); game.set("newBest", false);
    game.sound("whistle", 0.4);
    draw(st, game, 0);
  },
  update(me, game, dt) { tick(this, game, dt); },
  on: {
    fingerDown(me, game, p) { this.fingers = Math.max(1, p.fingers || 1); },
    fingerUp(me, game, p) { this.fingers = p.fingers || 0; },
  },
});

function held(st, game) {
  if (game.feed && game.feed.mode === "preview") return demoHold(st);
  const k = game.input && game.input.keys;
  return st.fingers > 0 || !!(k && k.has && (k.has(" ") || k.has("ArrowRight") || k.has("d")));
}

/** The feed's preview card drives itself: held for the up-right straights, let go for the up-left ones, turning a little before each corner. */
function demoHold(st) {
  let cur = null, t = 0;
  for (const s of st.segs) {
    const rx = st.x - s.a[0], rz = st.z - s.a[1];
    const tt = rx * s.d[0] + rz * s.d[1], p = rx * s.d[1] - rz * s.d[0];
    if (tt >= -W / 2 && tt <= s.L + W / 2 && Math.abs(p) <= W / 2 + 0.3) { cur = s; t = tt; if (s.n >= st.segNo) break; }
  }
  if (!cur) return st.side > 0;
  const next = st.segs.find((s) => s.n === cur.n + 1);
  return (next && t > cur.L - st.v * 0.16 ? next.side : cur.side) > 0;
}

/** One more straight at the end of the road, at right angles to the last one. */
function addSeg(st, game) {
  const prev = st.segs[st.segs.length - 1];
  const side = prev ? -prev.side : -1;
  const n = st.n++;
  const a = prev ? [prev.a[0] + prev.d[0] * prev.L, prev.a[1] + prev.d[1] * prev.L] : [0, -4];
  const hard = Math.min(1, n / 70);
  const L = n === 0 ? 16 : Math.round((3 + game.random(0, 1) * (8 - 3.5 * hard) + (1 - hard) * 2) * 2) / 2;
  const d = dirFor(side), yaw = yawFor(side), px = d[1], pz = -d[0];
  const g = { n, a, d, L, side, yaw, s0: prev ? prev.s0 + prev.L : 0, art: [], coins: [] };
  const at = (t, off, y) => [a[0] + d[0] * t + px * off, y, a[1] + d[1] * t + pz * off];
  const put = (name, p, sx, sy, sz, ry) => { const o = game.spawn(name, p); if (o) { o.setScale(sx, sy, sz); o.setRotation(0, ry, 0); g.art.push(o); } return o; };
  put("Road", at(L / 2, 0, -0.35), W, 0.7, L + W, yaw);
  put("Kerb", at(L / 2, W / 2 - 0.1, 0.05), 0.22, 0.14, L + W, yaw);
  put("Kerb", at(L / 2, -W / 2 + 0.1, 0.05), 0.22, 0.14, L + W, yaw);
  if (L > W) put("Road line", at(L / 2, 0, 0.012), 0.14, 0.02, L - W * 0.6, yaw);
  put("Pillar", at(0, 0, -6.5), 1.1, 11.5, 1.1, 0);
  // Coins down the middle of the straight.
  if (n > 0 && game.chance(0.55)) {
    const c = 1 + Math.floor(game.random(0, 3));
    for (let i = 0; i < c; i++) {
      const t = L / 2 + (i - (c - 1) / 2) * 1.3;
      if (t < 0.6 || t > L - 0.6) continue;
      const o = game.spawn("Coin", at(t, 0, 0.75));
      g.coins.push({ x: at(t, 0, 0)[0], z: at(t, 0, 0)[2], art: o, taken: false });
    }
  }
  // Now and then a floating island off to the side.
  if (n > 1 && game.chance(0.35)) {
    const off = (game.chance(0.5) ? 1 : -1) * (W / 2 + 4 + game.random(0, 4));
    const o = game.spawn("Island", at(L / 2, off, -2.5 - game.random(0, 3)));
    if (o) { o.setRotation(0, game.random(0, 360), 0); g.art.push(o); }
  }
  st.segs.push(g);
  return g;
}

/** The straight the point is on (with a little give at the edges), or null. */
function onRoad(st, x, z) {
  const half = W / 2 + 0.25;
  for (const g of st.segs) {
    const rx = x - g.a[0], rz = z - g.a[1];
    const t = rx * g.d[0] + rz * g.d[1], p = rx * g.d[1] - rz * g.d[0];
    if (t >= -W / 2 && t <= g.L + W / 2 && Math.abs(p) <= half) return g;
  }
  return null;
}

function endRun(st, game) {
  if (st.over) return;
  st.over = true;
  const dist = Math.floor(st.dist);
  const better = dist > st.best;
  if (better) game.set("best", dist);
  game.set("coins", Number(game.get("coins") || 0) + st.coins);
  saveNow(game);
  const medal = dist >= MEDALS[2] ? 3 : dist >= MEDALS[1] ? 2 : dist >= MEDALS[0] ? 1 : 0;
  game.set("won", medal > 0); game.set("newBest", better && dist > 0);
  game.set("resultTitle", "Off the road!");
  game.set("resultStars", medalLine(medal));
  game.set("resultLine1", dist + " m · " + st.turns + " corners · +" + st.coins + " coins");
  const next = MEDALS.find((m) => m > dist);
  game.set("resultLine2", "Best " + Math.max(dist, st.best) + " m" + (next ? " · next medal at " + next + " m" : ""));
  game.wait(0.5, () => game.showScreen("Results"));
}

function tick(st, game, dt) {
  st.t += dt;
  const hold = held(st, game);
  if (st.wait > 0) {
    st.wait -= dt;
    if (st.wait <= 0) { game.popText("GO!", [st.x, 2, st.z + 3], { color: "#FFFFFF", size: 1.4, life: 0.8 }); game.sound("select", 0.6); }
  } else if (!st.over) {
    if (st.t > 4) game.set("hint", false);
    const side = hold ? 1 : -1;
    if (side !== st.side && !st.falling) { st.side = side; game.sound("whoosh", 0.3); game.vibrate(8); }
    if (!st.falling) {
      const turn = st.spec.turn * dt, target = yawFor(st.side);
      st.yaw += Math.max(-turn, Math.min(turn, target - st.yaw));
      st.velYaw += (st.yaw - st.velYaw) * Math.min(1, st.spec.grip * dt);
      const vt = Math.min(VMAX, V0 + st.dist / RAMP);
      st.v += (vt - st.v) * Math.min(1, dt * 1.5);
    }
    const r = st.velYaw * Math.PI / 180;
    st.x += Math.sin(r) * st.v * dt; st.z += Math.cos(r) * st.v * dt;
    if (!st.falling) {
      const g = onRoad(st, st.x, st.z);
      if (!g) {
        st.falling = true; st.vy = 1.5;
        game.sound("fail", 0.8); game.shake(0.3, 0.4); game.vibrate(80);
        game.burst([st.x, 0, st.z], { color: "#D9D9D9", color2: "#FFFFFF", count: 20, speed: 3 });
      } else {
        const t = (st.x - g.a[0]) * g.d[0] + (st.z - g.a[1]) * g.d[1];
        st.dist = Math.max(st.dist, g.s0 + Math.max(0, Math.min(g.L, t)));
        if (g.n > st.segNo) {
          st.segNo = g.n; st.turns++;
          const slide = Math.abs(st.yaw - st.velYaw);
          if (slide > 18) { st.combo++; if (st.combo >= 3) game.popText("DRIFT ×" + st.combo, [st.x, 2.2, st.z], { color: "#FFD23C", size: 0.9 }); }
          else st.combo = 0;
        }
        for (const c of g.coins) {
          if (c.taken) continue;
          const dx = c.x - st.x, dz = c.z - st.z;
          if (dx * dx + dz * dz > 1.3 * 1.3) continue;
          c.taken = true; st.coins++;
          if (c.art) c.art.destroy();
          game.sound("coin", 0.5);
          game.burst([c.x, 0.8, c.z], { color: "#FFD23C", color2: "#FFFFFF", count: 10, speed: 2.5, shape: "star" });
          if (st.coins % 5 === 0) game.popText("+" + st.coins, [c.x, 1.8, c.z], { color: "#FFE066", size: 0.8 });
        }
        if (!st.bestShown && st.dist > st.best) { st.bestShown = true; game.popText("NEW BEST!", [st.x, 2.5, st.z + 2], { color: "#FFD23C", size: 1.1 }); game.sound("cheer", 0.6); }
      }
    } else {
      st.vy -= 24 * dt; st.y += st.vy * dt; st.spin += dt * 160; st.v *= Math.max(0, 1 - dt * 0.6);
      if (st.y < -6) endRun(st, game);
    }
    // Tyre smoke while sliding.
    st.smokeT -= dt;
    if (!st.falling && Math.abs(st.yaw - st.velYaw) > 10 && st.smokeT <= 0) {
      st.smokeT = 0.045;
      const yr = st.yaw * Math.PI / 180, bx = -Math.sin(yr) * 1.2, bz = -Math.cos(yr) * 1.2;
      game.burst([st.x + bx, 0.25, st.z + bz], { color: "#EDEDED", color2: "#BDBDBD", count: 3, speed: 0.9, size: 0.5, life: 0.7, gravity: -0.5 });
    }
    game.set("score", Math.floor(st.dist));
    game.set("runCoins", st.coins);
    game.set("speedText", Math.round(st.v * 3.6) + " km/h");
  }
  // Road ahead and behind.
  while (st.segs[st.segs.length - 1].s0 < st.dist + 70) addSeg(st, game);
  while (st.segs.length > 4 && st.segs[0].s0 + st.segs[0].L < st.dist - 25) {
    const g = st.segs.shift();
    for (const o of g.art) if (o) o.destroy();
    for (const c of g.coins) if (c.art && !c.taken) c.art.destroy();
  }
  draw(st, game, dt);
}

function draw(st, game, dt) {
  if (st.car) {
    st.car.setPosition(st.x, st.y, st.z);
    const roll = Math.max(-12, Math.min(12, (st.yaw - st.velYaw) * 0.25));
    st.car.setRotation(st.falling ? st.spin * 0.4 : 0, st.yaw, st.falling ? st.spin : roll);
  }
  // Coins spin.
  for (const g of st.segs) for (const c of g.coins) if (c.art && !c.taken) c.art.setRotation(90, st.t * 180, 0);
  // The camera leads a little the way the car is sliding, so the next corner is in view.
  const lead = st.falling ? 0 : Math.sin(st.velYaw * Math.PI / 180) * st.v * 0.2;
  st.camX += (st.x + lead - st.camX) * Math.min(1, (dt || 1) * 4);
  if (st.cam) {
    const cy = st.falling ? 0 : st.y;
    st.cam.setPosition(st.camX, 16 + cy * 0.3, st.z - 9);
    st.cam.faceTowards([st.camX, cy * 0.5, st.z + 5]);
  }
}

},
"scr_nq7er0e": function (behaviour, libs) {"use strict";
// Showroom: four cars on pads. Tap one you own to drive it, or buy it with coins.
const CARS = [{"name":"Red Dart","model":"veh-car-red-3d","cost":0,"turn":400,"grip":6.5},{"name":"Yellow Cab","model":"veh-taxi-3d","cost":120,"turn":440,"grip":7.5},{"name":"Patrol","model":"veh-police-3d","cost":300,"turn":480,"grip":8.5},{"name":"Bolt GT","model":"veh-race-car-3d","cost":700,"turn":540,"grip":10}];
function readCars(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("garage") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.owned = Array.isArray(d.owned) ? d.owned.map(Number).filter((i) => i >= 0 && i < CARS.length) : [];
  if (!d.owned.includes(0)) d.owned.unshift(0);
  d.pick = d.owned.includes(Number(d.pick)) ? Number(d.pick) : 0;
  return d;
}

function saveNow(game) { game.set("saveTick", Number(game.get("saveTick") || 0) + 1); }
function medalLine(n) { return ["☆☆☆ no medal yet", "★☆☆ Bronze", "★★☆ Silver", "★★★ Gold"][Math.max(0, Math.min(3, n))]; }

behaviour("Showroom", {
  start(me, game) { this.t = 0; render(game); },
  update(me, game, dt) {
    this.t += dt;
    const d = readCars(game);
    const car = game.find("Car " + (d.pick + 1));
    if (car) car.setRotation(0, 200 + Math.sin(this.t * 1.2) * 25, 0);
  },
  on: {
    tapAnywhere(me, game, tapped) {
      if (!tapped) return;
      const m = /^Car (\d)/.exec(tapped.name);
      if (m) choose(game, Number(m[1]) - 1);
    },
  },
});

function render(game) {
  const d = readCars(game), coins = Number(game.get("coins") || 0);
  CARS.forEach((c, i) => {
    const owned = d.owned.includes(i), on = d.pick === i;
    const pad = game.find("Car " + (i + 1) + " pad");
    if (pad) pad.setColor(on ? "#FFD23C" : owned ? "#F2F3F5" : coins >= c.cost ? "#7CD992" : "#5B6478");
    const label = game.find("Car " + (i + 1) + " label");
    if (label) label.setText(on ? "✓ " + c.name : owned ? c.name : "● " + c.cost);
  });
  game.set("carName", CARS[d.pick].name);
}

function choose(game, i) {
  const d = readCars(game), c = CARS[i];
  if (!c) return;
  const pad = game.find("Car " + (i + 1) + " pad");
  const at = pad ? [pad.x, pad.y + 2.2, pad.z] : [0, 2, 0];
  if (!d.owned.includes(i)) {
    const coins = Number(game.get("coins") || 0);
    if (coins < c.cost) {
      game.sound("fail", 0.45); game.vibrate(20);
      game.popText("Need " + (c.cost - coins) + " more", at, { color: "#FF9A8F", size: 0.5 });
      return;
    }
    game.set("coins", coins - c.cost);
    d.owned.push(i);
    game.sound("combo", 0.8);
    game.burst(at, { color: "#FFD23C", color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
    game.popText(c.name + "!", at, { color: "#FFE066", size: 0.7 });
  } else game.sound("select", 0.6);
  d.pick = i;
  game.set("garage", JSON.stringify(d));
  saveNow(game);
  render(game);
}

},
};
