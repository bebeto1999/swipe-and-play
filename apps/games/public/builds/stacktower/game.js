/* Stack Tower: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_yl1wqkz","name":"Stack Tower","mode":"3d","start":"s_r88gcph","scenes":[{"id":"s_r88gcph","name":"Menu","mode":"3d","look":"studio","objects":[{"id":"o_upepm8h","name":"Camera","kind":"camera","parent":null,"position":[16,14.7,16],"rotation":[-30,45,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":7.2,"near":0.1,"far":200,"main":true,"clearColor":"#B9D8F2"},"about":"Looks down at the tower from a corner (orthographic). The Stack builder raises it with the tower."},{"id":"o_dq9pyp9","name":"Sun light","kind":"light","parent":null,"position":[0,13,0],"rotation":[50,35,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF7E8","intensity":1.8,"shadows":true}},{"id":"o_xbdt54u","name":"Backdrop","kind":"primitive","parent":"o_upepm8h","position":[0,0,-80],"rotation":[90,0,0],"scale":[60,1,90],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"plane","material":{"color":"#BFD9F0","gloss":0.35,"unlit":true},"castShadows":false,"receiveShadows":false},"ignoreTaps":true,"about":"A soft colour behind everything; it rides on the camera and the script shifts its colour as the tower grows."},{"id":"o_xgd82u3","name":"Showcase tower","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_0s4hp1w","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":18,"axis":"y"}}],"about":"A finished tower that turns slowly (Spin built-in)."},{"id":"o_8g7ht4e","name":"Showcase base","kind":"primitive","parent":"o_xgd82u3","position":[0,-4,0],"rotation":[0,0,0],"scale":[3.2,8,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3B4A6B","gloss":0.35},"castShadows":true,"receiveShadows":true}},{"id":"o_siw25ty","name":"Showcase slab 1","kind":"primitive","parent":"o_xgd82u3","position":[0,0.225,0],"rotation":[0,0,0],"scale":[3.2,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#51AAD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_9n0boxh","name":"Showcase slab 2","kind":"primitive","parent":"o_xgd82u3","position":[0,0.675,0],"rotation":[0,0,0],"scale":[3.2,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#519BD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_wbr4rnq","name":"Showcase slab 3","kind":"primitive","parent":"o_xgd82u3","position":[0,1.125,0],"rotation":[0,0,0],"scale":[3.2,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#518BD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_e522bsi","name":"Showcase slab 4","kind":"primitive","parent":"o_xgd82u3","position":[0.12,1.5750000000000002,0],"rotation":[0,0,0],"scale":[2.95,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#517CD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_k5y4f4o","name":"Showcase slab 5","kind":"primitive","parent":"o_xgd82u3","position":[0.12,2.025,0],"rotation":[0,0,0],"scale":[2.95,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#516CD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_vk1ov3y","name":"Showcase slab 6","kind":"primitive","parent":"o_xgd82u3","position":[0.12,2.475,0],"rotation":[0,0,0],"scale":[2.95,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#515DD6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_yf3a32z","name":"Showcase slab 7","kind":"primitive","parent":"o_xgd82u3","position":[0.12,2.9250000000000003,-0.12],"rotation":[0,0,0],"scale":[2.95,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#5651D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_d2iha31","name":"Showcase slab 8","kind":"primitive","parent":"o_xgd82u3","position":[0.12,3.375,-0.12],"rotation":[0,0,0],"scale":[2.95,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#6551D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_k0w7xmk","name":"Showcase slab 9","kind":"primitive","parent":"o_xgd82u3","position":[0.12,3.825,-0.12],"rotation":[0,0,0],"scale":[2.95,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#7551D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_jwzch14","name":"Showcase slab 10","kind":"primitive","parent":"o_xgd82u3","position":[0.24,4.2749999999999995,-0.12],"rotation":[0,0,0],"scale":[2.7,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#8451D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_cnldzo2","name":"Showcase slab 11","kind":"primitive","parent":"o_xgd82u3","position":[0.24,4.725,-0.12],"rotation":[0,0,0],"scale":[2.7,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#9451D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_mjnxn75","name":"Showcase slab 12","kind":"primitive","parent":"o_xgd82u3","position":[0.24,5.175,-0.12],"rotation":[0,0,0],"scale":[2.7,0.45,2.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#A351D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_wjbvw7v","name":"Showcase slab 13","kind":"primitive","parent":"o_xgd82u3","position":[0.24,5.625,-0.24],"rotation":[0,0,0],"scale":[2.7,0.45,2.7],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#B351D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_9n1oabs","name":"Showcase slab 14","kind":"primitive","parent":"o_xgd82u3","position":[0.24,6.075,-0.24],"rotation":[0,0,0],"scale":[2.7,0.45,2.7],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#C251D6","gloss":0.45},"castShadows":true,"receiveShadows":true}},{"id":"o_k4o9dcn","name":"Floating slab","kind":"primitive","parent":null,"position":[0.6,7.5,-0.2],"rotation":[0,0,0],"scale":[2.7,0.45,2.7],"visible":true,"tags":[],"behaviours":[{"id":"b_a1v2m5a","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.25,"speed":1.2}}],"render":{"primitive":"box","material":{"color":"#D251D6","gloss":0.45},"castShadows":true,"receiveShadows":true},"about":"The next slab, hovering."}],"rules":[{"id":"r_ahoszra","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"menu"}],"hud":["sc_i0cl41a"],"gravity":0,"floorY":null,"transition":"fade","post":{"enabled":true,"bloom":0.25,"bloomThreshold":0.85,"vignette":0.35,"saturation":1.1,"contrast":1.05,"brightness":1.02,"fringing":0,"sharpen":0.1},"lookOverrides":{"sky":"#B9D8F2","horizon":"#DCEBF7","ambient":"#C9CFDB","sun":"#FFF7E8","sunIntensity":1.7,"shadows":true,"fog":false,"exposure":1,"toneMapping":"aces"},"about":"The title: a tower of colour slowly turning."},{"id":"s_4p9ef1g","name":"Play","mode":"3d","look":"studio","objects":[{"id":"o_6i0a648","name":"Camera","kind":"camera","parent":null,"position":[16,12.5,16],"rotation":[-30,45,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":true,"orthoHeight":8.4,"near":0.1,"far":200,"main":true,"clearColor":"#B9D8F2"},"about":"Looks down at the tower from a corner (orthographic). The Stack builder raises it with the tower."},{"id":"o_btgxdpj","name":"Sun light","kind":"light","parent":null,"position":[0,13,0],"rotation":[50,35,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF7E8","intensity":1.8,"shadows":true}},{"id":"o_zh6dys1","name":"Backdrop","kind":"primitive","parent":"o_6i0a648","position":[0,0,-80],"rotation":[90,0,0],"scale":[60,1,90],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"plane","material":{"color":"#BFD9F0","gloss":0.35,"unlit":true},"castShadows":false,"receiveShadows":false},"ignoreTaps":true,"about":"A soft colour behind everything; it rides on the camera and the script shifts its colour as the tower grows."},{"id":"o_d09jaac","name":"Base","kind":"primitive","parent":null,"position":[0,-4,0],"rotation":[0,0,0],"scale":[3.2,8,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3B4A6B","gloss":0.3},"castShadows":true,"receiveShadows":true},"about":"The pillar the tower stands on."},{"id":"o_sgtih4c","name":"Base slab","kind":"primitive","parent":null,"position":[0,0.225,0],"rotation":[0,0,0],"scale":[3.2,0.45,3.2],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#51AAD6","gloss":0.45},"castShadows":true,"receiveShadows":true},"about":"The first slab; the builder colours it."},{"id":"o_wj7gxbx","name":"Slab","kind":"primitive","parent":null,"position":[0,-60,0],"rotation":[0,0,0],"scale":[3.2,0.45,3.2],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#7FB5FF","gloss":0.45},"castShadows":true,"receiveShadows":true},"about":"Template: a slab of the tower (the builder sizes and colours each one).","ignoreTaps":true},{"id":"o_n30lsmn","name":"Slice","kind":"primitive","parent":null,"position":[0,-60,0],"rotation":[0,0,0],"scale":[1,0.45,1],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#7FB5FF","gloss":0.45},"castShadows":true,"receiveShadows":true},"about":"Template: an overhang sliced off a slab; it tumbles away.","ignoreTaps":true},{"id":"o_uamvlwh","name":"Ripple","kind":"primitive","parent":null,"position":[0,-60,0],"rotation":[0,0,0],"scale":[3,1,3],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"plane","material":{"color":"#FFFFFF","gloss":0.35,"unlit":true},"castShadows":false,"receiveShadows":false},"about":"Template: the white flash that spreads out under a perfect drop.","ignoreTaps":true},{"id":"o_v0vjr5g","name":"Tower","kind":"group","parent":null,"position":[0,0,0],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[{"id":"b_4iwytk2","kind":"script","ref":"scr_jx78m1f","name":"Stack builder","on":true,"settings":{}}],"about":"Runs the Stack builder script."}],"rules":[{"id":"r_awpj0ga","name":"Save the best","on":true,"when":[{"type":"varChanged","params":{"name":"best"}}],"then":[{"type":"save","params":{}}],"group":"progress","words":"A new best score is saved on the device."},{"id":"r_abuxi65","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"whoosh","volume":0.4}}],"group":"juice"}],"hud":["sc_n40xftv"],"gravity":0,"floorY":null,"transition":"fade","post":{"enabled":true,"bloom":0.25,"bloomThreshold":0.85,"vignette":0.35,"saturation":1.1,"contrast":1.05,"brightness":1.02,"fringing":0,"sharpen":0.1},"lookOverrides":{"sky":"#B9D8F2","horizon":"#DCEBF7","ambient":"#C9CFDB","sun":"#FFF7E8","sunIntensity":1.7,"shadows":true,"fog":false,"exposure":1,"toneMapping":"aces"},"about":"The tower. The Tower object runs the Stack builder: it spawns slabs, slices and ripples from the hidden templates."}],"screens":[{"id":"sc_n40xftv","name":"Stack HUD","kind":"hud","elements":[{"id":"e_e9qvofm","type":"text","text":"Best {best}","anchor":"top","align":"left","size":"small","color":"#FFFFFF"},{"id":"e_wngzm8a","type":"text","text":"{score}","anchor":"top","align":"center","size":"huge","color":"#FFFFFF"},{"id":"e_uz7sna6","type":"button","text":"II","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]},{"id":"e_dgvkhgd","type":"text","text":"Tap anywhere to drop the slab","anchor":"bottom","color":"#FFFFFF","showWhen":{"name":"score","op":"lt","value":3}}],"pausesGame":false},{"id":"sc_bfwhluc","name":"Pause","kind":"overlay","elements":[{"id":"e_tcs03s1","type":"text","text":"Paused","anchor":"center","size":"huge","color":"#FFFFFF"},{"id":"e_vrqv4k4","type":"text","text":"Height {score} · best {best}","anchor":"center","color":"#E3ECF7"},{"id":"e_i5wnyee","type":"button","text":"Resume","anchor":"center","size":"big","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_dkyms3m","type":"button","text":"Restart","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_vyaj18k","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(24,32,58,0.82)","pausesGame":true},{"id":"sc_w0rzpja","name":"Results","kind":"overlay","elements":[{"id":"e_gch610t","type":"text","text":"{resultTitle}","anchor":"center","size":"big","color":"#FFFFFF"},{"id":"e_e1s2uk6","type":"text","text":"{score}","anchor":"center","size":"huge","color":"#FFE27A"},{"id":"e_hdgwcjf","type":"text","text":"slabs high","anchor":"center","size":"small","color":"#E3ECF7"},{"id":"e_3ckrs61","type":"text","text":"{resultStars}","anchor":"center","size":"huge","color":"#FFD23C"},{"id":"e_kkws5ms","type":"text","text":"{medal}","anchor":"center","size":"small","color":"#FFD23C"},{"id":"e_igw726e","type":"text","text":"Best {best}","anchor":"center","color":"#FFFFFF"},{"id":"e_7dt35of","type":"text","text":"{resultLine}","anchor":"center","size":"small","color":"#E3ECF7"},{"id":"e_frq3783","type":"spacer","anchor":"center"},{"id":"e_i362k4h","type":"button","text":"Play again","anchor":"center","size":"big","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"playSound","params":{"preset":"select"}},{"type":"restartScene","params":{}}]},{"id":"e_gaqyo7j","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Results"}},{"type":"goToScene","params":{"scene":"Menu"}}]}],"background":"rgba(24,32,58,0.82)","pausesGame":false},{"id":"sc_i0cl41a","name":"Menu screen","kind":"hud","elements":[{"id":"e_wwvh3m0","type":"spacer","anchor":"top"},{"id":"e_phkx8wp","type":"text","text":"STACK","anchor":"top","size":"huge","color":"#FFFFFF"},{"id":"e_be3ql5q","type":"text","text":"TOWER","anchor":"top","size":"huge","color":"#FFE27A"},{"id":"e_j5po5vs","type":"text","text":"How high can you go?","anchor":"top","color":"#E3ECF7"},{"id":"e_luic40v","type":"text","text":"Tap to drop each sliding slab","anchor":"bottom","size":"small","color":"#E3ECF7"},{"id":"e_duy0btx","type":"text","text":"Overhangs get sliced off · perfect drops grow it back","anchor":"bottom","size":"small","color":"#E3ECF7"},{"id":"e_i44tj6l","type":"spacer","anchor":"bottom"},{"id":"e_pt3zh9y","type":"button","text":"Play","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_8yknwtv","type":"text","text":"Best {best}","anchor":"bottom","size":"small","color":"#FFD23C"}],"pausesGame":false}],"variables":[{"name":"score","type":"number","value":0,"saved":false},{"name":"best","type":"number","value":0,"saved":true},{"name":"newBest","type":"boolean","value":false,"saved":false},{"name":"resultTitle","type":"string","value":"","saved":false},{"name":"resultStars","type":"string","value":"","saved":false},{"name":"medal","type":"string","value":"","saved":false},{"name":"resultLine","type":"string","value":"","saved":false},{"name":"playing","type":"boolean","value":false,"saved":false}],"assets":[],"scripts":[{"id":"scr_jx78m1f","name":"Stack builder","from":"developer","lang":"js","source":"// Stack builder: slides a slab over the tower, drops it on a tap, slices off the overhang, keeps\n// the perfect-drop combo, colours each layer, raises the camera and ends the run on a miss.\nconst S = {\"slabH\":0.45,\"start\":3.2,\"range\":3.9,\"perfect\":0.08,\"grow\":0.14,\"speed0\":2.4,\"speedUp\":0.055,\"speedCap\":60,\"hue0\":200,\"hueStep\":7,\"marks\":[15,30,50]};\nfunction hsl(h, s, l) {\n  h = ((h % 360) + 360) % 360;\n  const k = (n) => (n + h / 30) % 12;\n  const a = s * Math.min(l, 1 - l);\n  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));\n  const to = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, \"0\");\n  return (\"#\" + to(f(0)) + to(f(8)) + to(f(4))).toUpperCase();\n}\nfunction finishRun(game, score, marks, title, line) {\n  const best = Number(game.get(\"best\") || 0);\n  const isBest = score > best;\n  if (isBest) game.set(\"best\", score);\n  const stars = score >= marks[2] ? 3 : score >= marks[1] ? 2 : score >= marks[0] ? 1 : 0;\n  game.set(\"score\", score);\n  game.set(\"newBest\", isBest);\n  game.set(\"resultStars\", [\"☆☆☆\", \"★☆☆\", \"★★☆\", \"★★★\"][stars]);\n  game.set(\"medal\", [\"No medal yet · bronze at \" + marks[0], \"Bronze medal\", \"Silver medal\", \"Gold medal\"][stars]);\n  game.set(\"resultTitle\", isBest && score > 0 ? \"New best!\" : title);\n  game.set(\"resultLine\", line || \"\");\n  game.set(\"playing\", false);\n  return { stars, isBest };\n}\n\nfunction speedAt(n) { return S.speed0 + Math.min(n, S.speedCap) * S.speedUp; }\nfunction colorAt(n) { return hsl(S.hue0 + n * S.hueStep, 0.62, 0.58); }\nfunction skyAt(n) { return hsl(S.hue0 + n * S.hueStep + 40, 0.42, 0.8); }\nfunction yOf(n) { return n * S.slabH + S.slabH / 2; }\n\nfunction place(a, x, y, z, w, d) { if (!a) return; a.setPosition(x, y, z); a.setScale(w, S.slabH, d); }\n\n/** A new slab slides in over the top one, along x on odd layers and along z on even ones. */\nfunction newMover(st, game) {\n  const top = st.slabs[st.slabs.length - 1];\n  const n = st.slabs.length;\n  const axis = n % 2 ? \"x\" : \"z\";\n  const from = st.side = -st.side;                    // alternate sides\n  const c = { axis, n, x: top.x, z: top.z, w: top.w, d: top.d, off: from * S.range, dir: -from, a: game.spawn(\"Slab\", [top.x, yOf(n), top.z]) };\n  if (c.a) { c.a.setColor(colorAt(n)); }\n  st.cur = c;\n  moveMover(st, 0);\n}\n\nfunction moveMover(st, dt) {\n  const c = st.cur, top = st.slabs[st.slabs.length - 1];\n  if (!c) return;\n  c.off += c.dir * speedAt(st.score) * dt;\n  if (c.off > S.range) { c.off = 2 * S.range - c.off; c.dir = -1; }\n  if (c.off < -S.range) { c.off = -2 * S.range - c.off; c.dir = 1; }\n  if (c.axis === \"x\") { c.x = top.x + c.off; c.z = top.z; } else { c.z = top.z + c.off; c.x = top.x; }\n  place(c.a, c.x, yOf(c.n), c.z, c.w, c.d);\n}\n\n/** Drops the moving slab: perfect, sliced or missed. Returns \"perfect\" | \"cut\" | \"miss\". */\nfunction drop(st, me, game) {\n  const c = st.cur, top = st.slabs[st.slabs.length - 1];\n  if (!c || st.over) return null;\n  st.cur = null;\n  const off = c.off, size = c.axis === \"x\" ? c.w : c.d;\n  const y = yOf(c.n);\n  if (Math.abs(off) <= S.perfect) {\n    // Perfect: it snaps onto the slab below. From the third in a row the slab grows back a little.\n    c.x = top.x; c.z = top.z;\n    st.combo++;\n    if (st.combo >= 3) { c.w = Math.min(S.start, c.w + S.grow); c.d = Math.min(S.start, c.d + S.grow); }\n    place(c.a, c.x, y, c.z, c.w, c.d);\n    st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });\n    st.perfects++;\n    landed(st, me, game, true);\n    return \"perfect\";\n  }\n  const overlap = size - Math.abs(off);\n  if (overlap <= 0) {\n    // Missed the tower: the slab falls and the run is over.\n    st.combo = 0;\n    if (c.a) game.tween(c.a, { position: [c.x + Math.sign(off) * 2, y - 14, c.z], rotation: [60, 30, 40] }, 1.1, { ease: \"in\" });\n    gameOver(st, me, game);\n    return \"miss\";\n  }\n  st.combo = 0;\n  const sgn = Math.sign(off);\n  const centre = (c.axis === \"x\" ? top.x : top.z) + off / 2;\n  const chunkC = centre + sgn * (overlap / 2 + Math.abs(off) / 2);\n  if (c.axis === \"x\") { c.x = centre; c.w = overlap; } else { c.z = centre; c.d = overlap; }\n  place(c.a, c.x, y, c.z, c.w, c.d);\n  st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });\n  // The overhang is sliced off and tumbles down.\n  const cx = c.axis === \"x\" ? chunkC : c.x, cz = c.axis === \"z\" ? chunkC : c.z;\n  const cw = c.axis === \"x\" ? Math.abs(off) : c.w, cd = c.axis === \"z\" ? Math.abs(off) : c.d;\n  const chunk = game.spawn(\"Slice\", [cx, y, cz]);\n  if (chunk) {\n    chunk.setScale(cw, S.slabH, cd); chunk.setColor(colorAt(c.n));\n    game.tween(chunk, { position: [cx + (c.axis === \"x\" ? sgn * 1.5 : 0), y - 12, cz + (c.axis === \"z\" ? sgn * 1.5 : 0)], rotation: [c.axis === \"z\" ? sgn * 70 : 10, 20, c.axis === \"x\" ? -sgn * 70 : 10] }, 1.2, { ease: \"in\" });\n    game.wait(1.3, () => chunk.destroy());\n  }\n  st.slices++;\n  landed(st, me, game, false);\n  return \"cut\";\n}\n\nfunction landed(st, me, game, perfect) {\n  st.score = st.slabs.length - 1;\n  game.set(\"score\", st.score);\n  const top = st.slabs[st.slabs.length - 1], y = yOf(st.slabs.length - 1);\n  if (perfect) {\n    game.sound(\"combo\", 0.5 + Math.min(0.4, st.combo * 0.08));\n    const r = game.spawn(\"Ripple\", [top.x, y + S.slabH / 2 + 0.02, top.z]);\n    if (r) { r.setScale(top.w + 0.2, 1, top.d + 0.2); st.ripples.push({ a: r, t: 0, w: top.w, d: top.d }); }\n    game.popText(st.combo >= 2 ? \"Perfect ×\" + st.combo : \"Perfect!\", [top.x, y + 1.2, top.z], { color: \"#FFFFFF\", size: 0.7 });\n    game.burst([top.x, y + 0.3, top.z], { color: \"#FFFFFF\", color2: colorAt(st.score + 2), count: 14 + st.combo * 4, speed: 2.5, shape: \"star\", gravity: 2 });\n    if (st.combo >= 3) game.postPulse({ bloom: 0.5 }, 0.4);\n    game.vibrate(15);\n  } else {\n    game.sound(\"place\", 0.7);\n    game.vibrate(8);\n  }\n  if (st.score % 10 === 0) { game.popText(st.score + \"!\", [top.x, y + 2, top.z], { color: \"#FFF4C2\", size: 1 }); game.sound(\"point\", 0.6); }\n  // Old slabs far below the camera stop drawing.\n  const old = st.slabs[st.slabs.length - 22];\n  if (old && old.a && old.a.visible) old.a.hide();\n  if (st.sky) st.sky.setColor(skyAt(st.score));\n  newMover(st, game);\n}\n\n// The feed's preview card plays itself: it drops near the centre, now and then a little off so slices fly.\nfunction demoStep(st, me, game) {\n  const c = st.cur;\n  if (!c || st.over) return;\n  if (st.botAim === null || st.botAim === undefined) {\n    const off = 0.12 + Math.random() * Math.min(0.5, (c.axis === \"x\" ? c.w : c.d) * 0.25);\n    st.botAim = Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -off : off);\n    st.botPrev = c.off;\n  }\n  // Drop as the slab passes the aim (or touches it).\n  const crossed = (st.botPrev - st.botAim) * (c.off - st.botAim) <= 0;\n  st.botPrev = c.off;\n  if (crossed) { drop(st, me, game); st.botAim = null; }\n}\n\nfunction gameOver(st, me, game) {\n  st.over = true;\n  game.shake(0.3, 0.4); game.vibrate(120); game.sound(\"over\", 0.8); game.flash(\"#FFFFFF\", 0.15);\n  const res = finishRun(game, st.score, S.marks, \"The tower is done\", st.perfects + \" perfect drops · \" + st.slices + \" slices\");\n  if (res.isBest && st.score > 0) game.wait(0.5, () => { game.sound(\"cheer\", 0.8); game.burst([0, yOf(st.slabs.length) + 1, 0], { color: \"#FFD23C\", color2: \"#FFFFFF\", count: 40, speed: 5, shape: \"star\" }); });\n  // Pull the camera back so the whole tower shows.\n  st.zoomOut = true;\n  game.wait(1.2, () => game.showScreen(\"Results\"));\n}\n\nbehaviour(\"Stack builder\", {\n  settings: {},\n  start(me, game) {\n    const st = this;\n    st.slabs = [{ x: 0, z: 0, w: S.start, d: S.start, a: game.find(\"Base slab\") }];\n    st.cur = null; st.over = false; st.score = 0; st.combo = 0; st.perfects = 0; st.slices = 0; st.side = 1;\n    st.ripples = []; st.camY = 0; st.t = 0;\n    st.cam = game.camera; st.sky = game.find(\"Backdrop\");\n    if (st.slabs[0].a) st.slabs[0].a.setColor(colorAt(0));\n    if (st.sky) st.sky.setColor(skyAt(0));\n    game.set(\"score\", 0); game.set(\"playing\", true); game.set(\"newBest\", false);\n    newMover(st, game);\n  },\n  update(me, game, dt) {\n    const st = this;\n    st.t += dt;\n    if (!st.over) moveMover(st, dt);\n    if (game.feed.mode === \"preview\") demoStep(st, me, game);\n    // Ripples spread out and fade.\n    for (const r of st.ripples) {\n      r.t += dt;\n      const k = Math.min(1, r.t / 0.45);\n      if (r.a) { r.a.setScale(r.w + 0.2 + k * 1.1, 1, r.d + 0.2 + k * 1.1); r.a.setOpacity(1 - k); }\n      if (k >= 1 && r.a) { r.a.destroy(); r.a = null; }\n    }\n    st.ripples = st.ripples.filter((r) => r.a);\n    // The camera rises with the tower (and backs off to show it all at the end).\n    const want = st.zoomOut ? Math.max(0, yOf(st.slabs.length) * 0.5 - 1) : Math.max(0, yOf(st.slabs.length) - 1.2);\n    st.camY += (want - st.camY) * Math.min(1, dt * (st.zoomOut ? 1.5 : 4));\n    if (st.cam) st.cam.setPosition(16, st.camY + 12.5, 16);\n  },\n  on: {\n    pointerDown(me, game) { if (game.feed.mode !== \"preview\") drop(this, me, game); },\n  },\n});\n","settings":[],"createdAt":1796690906721,"updatedAt":1796690906721,"steps":["A slab slides in over the tower, from one side and then the other, a little faster every layer.","Tap anywhere to drop it. The part hanging over the edge is sliced off and falls.","A perfect drop snaps into place with a ripple; three in a row grow the slab back a bit.","Every layer shifts colour and the camera rises with the tower.","Miss the tower and the run ends: score, best and a medal (bronze 15, silver 30, gold 50)."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"candy","primary":"#FF6FA8","accent":"#FFE27A","text":"#FFFFFF","panel":"rgba(24,32,58,0.86)","font":"rounded"},"feed":{"play":{"scene":"Play"},"preview":{"scene":"Play","autoplay":"none"},"results":{"screens":["Results"]},"score":"score","length":"short","moods":["quick-reflex","chill"],"category":"timing","palette":["#B9D8F2","#DCEBF7","#FF6FA8","#3B4A6B","#FFE27A","#18203A"]}},"createdAt":1796690906721,"updatedAt":1796690906721,"example":"stacktower"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{}};
window.__MMINER_SCRIPTS__ = {
"scr_jx78m1f": function (behaviour, libs) {"use strict";
// Stack builder: slides a slab over the tower, drops it on a tap, slices off the overhang, keeps
// the perfect-drop combo, colours each layer, raises the camera and ends the run on a miss.
const S = {"slabH":0.45,"start":3.2,"range":3.9,"perfect":0.08,"grow":0.14,"speed0":2.4,"speedUp":0.055,"speedCap":60,"hue0":200,"hueStep":7,"marks":[15,30,50]};
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  return ("#" + to(f(0)) + to(f(8)) + to(f(4))).toUpperCase();
}
function finishRun(game, score, marks, title, line) {
  const best = Number(game.get("best") || 0);
  const isBest = score > best;
  if (isBest) game.set("best", score);
  const stars = score >= marks[2] ? 3 : score >= marks[1] ? 2 : score >= marks[0] ? 1 : 0;
  game.set("score", score);
  game.set("newBest", isBest);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("medal", ["No medal yet · bronze at " + marks[0], "Bronze medal", "Silver medal", "Gold medal"][stars]);
  game.set("resultTitle", isBest && score > 0 ? "New best!" : title);
  game.set("resultLine", line || "");
  game.set("playing", false);
  return { stars, isBest };
}

function speedAt(n) { return S.speed0 + Math.min(n, S.speedCap) * S.speedUp; }
function colorAt(n) { return hsl(S.hue0 + n * S.hueStep, 0.62, 0.58); }
function skyAt(n) { return hsl(S.hue0 + n * S.hueStep + 40, 0.42, 0.8); }
function yOf(n) { return n * S.slabH + S.slabH / 2; }

function place(a, x, y, z, w, d) { if (!a) return; a.setPosition(x, y, z); a.setScale(w, S.slabH, d); }

/** A new slab slides in over the top one, along x on odd layers and along z on even ones. */
function newMover(st, game) {
  const top = st.slabs[st.slabs.length - 1];
  const n = st.slabs.length;
  const axis = n % 2 ? "x" : "z";
  const from = st.side = -st.side;                    // alternate sides
  const c = { axis, n, x: top.x, z: top.z, w: top.w, d: top.d, off: from * S.range, dir: -from, a: game.spawn("Slab", [top.x, yOf(n), top.z]) };
  if (c.a) { c.a.setColor(colorAt(n)); }
  st.cur = c;
  moveMover(st, 0);
}

function moveMover(st, dt) {
  const c = st.cur, top = st.slabs[st.slabs.length - 1];
  if (!c) return;
  c.off += c.dir * speedAt(st.score) * dt;
  if (c.off > S.range) { c.off = 2 * S.range - c.off; c.dir = -1; }
  if (c.off < -S.range) { c.off = -2 * S.range - c.off; c.dir = 1; }
  if (c.axis === "x") { c.x = top.x + c.off; c.z = top.z; } else { c.z = top.z + c.off; c.x = top.x; }
  place(c.a, c.x, yOf(c.n), c.z, c.w, c.d);
}

/** Drops the moving slab: perfect, sliced or missed. Returns "perfect" | "cut" | "miss". */
function drop(st, me, game) {
  const c = st.cur, top = st.slabs[st.slabs.length - 1];
  if (!c || st.over) return null;
  st.cur = null;
  const off = c.off, size = c.axis === "x" ? c.w : c.d;
  const y = yOf(c.n);
  if (Math.abs(off) <= S.perfect) {
    // Perfect: it snaps onto the slab below. From the third in a row the slab grows back a little.
    c.x = top.x; c.z = top.z;
    st.combo++;
    if (st.combo >= 3) { c.w = Math.min(S.start, c.w + S.grow); c.d = Math.min(S.start, c.d + S.grow); }
    place(c.a, c.x, y, c.z, c.w, c.d);
    st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });
    st.perfects++;
    landed(st, me, game, true);
    return "perfect";
  }
  const overlap = size - Math.abs(off);
  if (overlap <= 0) {
    // Missed the tower: the slab falls and the run is over.
    st.combo = 0;
    if (c.a) game.tween(c.a, { position: [c.x + Math.sign(off) * 2, y - 14, c.z], rotation: [60, 30, 40] }, 1.1, { ease: "in" });
    gameOver(st, me, game);
    return "miss";
  }
  st.combo = 0;
  const sgn = Math.sign(off);
  const centre = (c.axis === "x" ? top.x : top.z) + off / 2;
  const chunkC = centre + sgn * (overlap / 2 + Math.abs(off) / 2);
  if (c.axis === "x") { c.x = centre; c.w = overlap; } else { c.z = centre; c.d = overlap; }
  place(c.a, c.x, y, c.z, c.w, c.d);
  st.slabs.push({ x: c.x, z: c.z, w: c.w, d: c.d, a: c.a });
  // The overhang is sliced off and tumbles down.
  const cx = c.axis === "x" ? chunkC : c.x, cz = c.axis === "z" ? chunkC : c.z;
  const cw = c.axis === "x" ? Math.abs(off) : c.w, cd = c.axis === "z" ? Math.abs(off) : c.d;
  const chunk = game.spawn("Slice", [cx, y, cz]);
  if (chunk) {
    chunk.setScale(cw, S.slabH, cd); chunk.setColor(colorAt(c.n));
    game.tween(chunk, { position: [cx + (c.axis === "x" ? sgn * 1.5 : 0), y - 12, cz + (c.axis === "z" ? sgn * 1.5 : 0)], rotation: [c.axis === "z" ? sgn * 70 : 10, 20, c.axis === "x" ? -sgn * 70 : 10] }, 1.2, { ease: "in" });
    game.wait(1.3, () => chunk.destroy());
  }
  st.slices++;
  landed(st, me, game, false);
  return "cut";
}

function landed(st, me, game, perfect) {
  st.score = st.slabs.length - 1;
  game.set("score", st.score);
  const top = st.slabs[st.slabs.length - 1], y = yOf(st.slabs.length - 1);
  if (perfect) {
    game.sound("combo", 0.5 + Math.min(0.4, st.combo * 0.08));
    const r = game.spawn("Ripple", [top.x, y + S.slabH / 2 + 0.02, top.z]);
    if (r) { r.setScale(top.w + 0.2, 1, top.d + 0.2); st.ripples.push({ a: r, t: 0, w: top.w, d: top.d }); }
    game.popText(st.combo >= 2 ? "Perfect ×" + st.combo : "Perfect!", [top.x, y + 1.2, top.z], { color: "#FFFFFF", size: 0.7 });
    game.burst([top.x, y + 0.3, top.z], { color: "#FFFFFF", color2: colorAt(st.score + 2), count: 14 + st.combo * 4, speed: 2.5, shape: "star", gravity: 2 });
    if (st.combo >= 3) game.postPulse({ bloom: 0.5 }, 0.4);
    game.vibrate(15);
  } else {
    game.sound("place", 0.7);
    game.vibrate(8);
  }
  if (st.score % 10 === 0) { game.popText(st.score + "!", [top.x, y + 2, top.z], { color: "#FFF4C2", size: 1 }); game.sound("point", 0.6); }
  // Old slabs far below the camera stop drawing.
  const old = st.slabs[st.slabs.length - 22];
  if (old && old.a && old.a.visible) old.a.hide();
  if (st.sky) st.sky.setColor(skyAt(st.score));
  newMover(st, game);
}

// The feed's preview card plays itself: it drops near the centre, now and then a little off so slices fly.
function demoStep(st, me, game) {
  const c = st.cur;
  if (!c || st.over) return;
  if (st.botAim === null || st.botAim === undefined) {
    const off = 0.12 + Math.random() * Math.min(0.5, (c.axis === "x" ? c.w : c.d) * 0.25);
    st.botAim = Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -off : off);
    st.botPrev = c.off;
  }
  // Drop as the slab passes the aim (or touches it).
  const crossed = (st.botPrev - st.botAim) * (c.off - st.botAim) <= 0;
  st.botPrev = c.off;
  if (crossed) { drop(st, me, game); st.botAim = null; }
}

function gameOver(st, me, game) {
  st.over = true;
  game.shake(0.3, 0.4); game.vibrate(120); game.sound("over", 0.8); game.flash("#FFFFFF", 0.15);
  const res = finishRun(game, st.score, S.marks, "The tower is done", st.perfects + " perfect drops · " + st.slices + " slices");
  if (res.isBest && st.score > 0) game.wait(0.5, () => { game.sound("cheer", 0.8); game.burst([0, yOf(st.slabs.length) + 1, 0], { color: "#FFD23C", color2: "#FFFFFF", count: 40, speed: 5, shape: "star" }); });
  // Pull the camera back so the whole tower shows.
  st.zoomOut = true;
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Stack builder", {
  settings: {},
  start(me, game) {
    const st = this;
    st.slabs = [{ x: 0, z: 0, w: S.start, d: S.start, a: game.find("Base slab") }];
    st.cur = null; st.over = false; st.score = 0; st.combo = 0; st.perfects = 0; st.slices = 0; st.side = 1;
    st.ripples = []; st.camY = 0; st.t = 0;
    st.cam = game.camera; st.sky = game.find("Backdrop");
    if (st.slabs[0].a) st.slabs[0].a.setColor(colorAt(0));
    if (st.sky) st.sky.setColor(skyAt(0));
    game.set("score", 0); game.set("playing", true); game.set("newBest", false);
    newMover(st, game);
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    if (!st.over) moveMover(st, dt);
    if (game.feed.mode === "preview") demoStep(st, me, game);
    // Ripples spread out and fade.
    for (const r of st.ripples) {
      r.t += dt;
      const k = Math.min(1, r.t / 0.45);
      if (r.a) { r.a.setScale(r.w + 0.2 + k * 1.1, 1, r.d + 0.2 + k * 1.1); r.a.setOpacity(1 - k); }
      if (k >= 1 && r.a) { r.a.destroy(); r.a = null; }
    }
    st.ripples = st.ripples.filter((r) => r.a);
    // The camera rises with the tower (and backs off to show it all at the end).
    const want = st.zoomOut ? Math.max(0, yOf(st.slabs.length) * 0.5 - 1) : Math.max(0, yOf(st.slabs.length) - 1.2);
    st.camY += (want - st.camY) * Math.min(1, dt * (st.zoomOut ? 1.5 : 4));
    if (st.cam) st.cam.setPosition(16, st.camY + 12.5, 16);
  },
  on: {
    pointerDown(me, game) { if (game.feed.mode !== "preview") drop(this, me, game); },
  },
});

},
};
