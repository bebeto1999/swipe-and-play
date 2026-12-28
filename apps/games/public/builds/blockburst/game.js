/* Block Burst: made with mMiner 0.1.0, built for Swipe & Play. */
window.__MMINER_PROJECT__ = {"v":1,"id":"p_2x28g66","name":"Block Burst","mode":"3d","start":"s_8bsbrpk","scenes":[{"id":"s_8bsbrpk","name":"Main menu","mode":"3d","look":"night","objects":[{"id":"o_fa1q668","name":"Camera","kind":"camera","parent":null,"position":[0,19.5,11.6],"rotation":[-58,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":false,"orthoHeight":8,"near":0.5,"far":600,"main":true,"clearColor":"#07051C"}},{"id":"o_6qc4bch","name":"Sun light","kind":"light","parent":null,"position":[0,15,0],"rotation":[-62,28,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF1E0","intensity":1.7,"shadows":true}},{"id":"o_vo33oqz","name":"Pink light","kind":"light","parent":null,"position":[-6,7,-4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#FF5FCB","intensity":1.3,"shadows":false,"range":12}},{"id":"o_jjc6oh8","name":"Cyan light","kind":"light","parent":null,"position":[6,7,2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#22D3EE","intensity":1.3,"shadows":false,"range":12}},{"id":"o_arfjrxe","name":"Pad","kind":"primitive","parent":null,"position":[0,-0.25,0.6],"rotation":[0,0,0],"scale":[7.4,0.3,7.4],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#1A2266","gloss":0.7,"metalness":0.2},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_08e4agx","name":"Pad rim","kind":"primitive","parent":null,"position":[0,-0.42,0.6],"rotation":[0,0,0],"scale":[7.7,0.08,7.7],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#A66CFF","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_dllfg0x","name":"Showcase","kind":"group","parent":null,"position":[0,0,0.6],"rotation":[0,0,0],"scale":[1.55,1.55,1.55],"visible":true,"tags":[],"behaviours":[{"id":"b_h3cptsa","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":16,"axis":"y"}}]},{"id":"o_w7db2gv","name":"Show block 1","kind":"primitive","parent":"o_dllfg0x","position":[-1.05,0.3,-1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#661f2c","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_pfw0dzh","name":"Show block 2","kind":"primitive","parent":"o_dllfg0x","position":[0,0.3,-1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#66400b","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_zr31tnd","name":"Show block 3","kind":"primitive","parent":"o_dllfg0x","position":[1.05,0.3,-1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FFD60A","emissive":"#665604","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_66ooahy","name":"Show block 4","kind":"primitive","parent":"o_dllfg0x","position":[-1.05,0.3,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#185835","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_orwict5","name":"Show block 5","kind":"primitive","parent":"o_dllfg0x","position":[1.05,0.3,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0e545f","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_806obor","name":"Show block 6","kind":"primitive","parent":"o_dllfg0x","position":[-1.05,0.3,1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#4F7CFF","emissive":"#203266","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_63pjydo","name":"Show block 7","kind":"primitive","parent":"o_dllfg0x","position":[0,0.3,1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#422b66","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_9fe0lcn","name":"Show block 8","kind":"primitive","parent":"o_dllfg0x","position":[1.05,0.3,1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF5FCB","emissive":"#662651","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_tv0s7vs","name":"Show block 9","kind":"primitive","parent":"o_dllfg0x","position":[0,0.9199999999999999,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#661f2c","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_6xxq02i","name":"Show block 10","kind":"primitive","parent":"o_dllfg0x","position":[0,0.3,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#66400b","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_ql1t12z","name":"Show block 11","kind":"primitive","parent":"o_dllfg0x","position":[0,1.54,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FFD60A","emissive":"#665604","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_z30chvy","name":"Show block 12","kind":"primitive","parent":"o_dllfg0x","position":[-1.05,0.9199999999999999,-1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#185835","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_9k6sb6g","name":"Show block 13","kind":"primitive","parent":"o_dllfg0x","position":[1.05,0.9199999999999999,1.05],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0e545f","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_m9vqazp","name":"Floater 1","kind":"primitive","parent":null,"position":[-5.5,-1.5,-7],"rotation":[0,0,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_qh6rbz9","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-14,"axis":"x"}},{"id":"b_8ovnvv9","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.35}}],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#4d1721","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_z3eo4qf","name":"Floater 2","kind":"primitive","parent":null,"position":[5.6,-1,-8],"rotation":[37,53,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_c7bcj9g","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":18,"axis":"y"}},{"id":"b_wrafr9x","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.39999999999999997}}],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#4d3008","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_pc0bf27","name":"Floater 3","kind":"primitive","parent":null,"position":[-3.2,-3.5,-12],"rotation":[74,16,0],"scale":[1.4,1.4,1.4],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_k9piz2b","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-22,"axis":"y"}},{"id":"b_scdwa9j","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.44999999999999996}}],"render":{"primitive":"box","material":{"color":"#FFD60A","emissive":"#4d4003","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_ynumfpv","name":"Floater 4","kind":"primitive","parent":null,"position":[3.6,-2.5,-11.5],"rotation":[21,69,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_d34xqn5","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":26,"axis":"x"}},{"id":"b_6doammh","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.5}}],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#124228","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_fvc5097","name":"Floater 5","kind":"primitive","parent":null,"position":[0,-4.5,-15],"rotation":[58,32,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_1hcmnb5","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-30,"axis":"y"}},{"id":"b_tjjxu3l","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.55}}],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0a3f47","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_lwsi7hm","name":"Floater 6","kind":"primitive","parent":null,"position":[-5.8,-2,3.5],"rotation":[5,85,0],"scale":[1.4,1.4,1.4],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_l4lobm9","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":34,"axis":"y"}},{"id":"b_kv1w3it","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.6}}],"render":{"primitive":"box","material":{"color":"#4F7CFF","emissive":"#18254d","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_m0njlsk","name":"Floater 7","kind":"primitive","parent":null,"position":[5.9,-2.5,4.5],"rotation":[42,48,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_kmmsuc6","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-38,"axis":"x"}},{"id":"b_lfw3wne","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.65}}],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#32204d","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_bufdsmi","name":"Floater 8","kind":"primitive","parent":null,"position":[-2.4,-6,-18],"rotation":[79,11,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_rdtga7q","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":42,"axis":"y"}},{"id":"b_cmcmbhf","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.7}}],"render":{"primitive":"box","material":{"color":"#FF5FCB","emissive":"#4d1d3d","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}}],"rules":[{"id":"r_eqnn5cm","name":"Hello","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"pop","volume":0.4}}],"group":"scene"}],"hud":["sc_szbx33k"],"gravity":9.81,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#07051C","horizon":"#3A1A78","ambient":"#424A8C","sun":"#FFF1E0","sunIntensity":1.7,"shadows":true,"fog":false,"exposure":1.15,"toneMapping":"aces"},"post":{"enabled":true,"bloom":0.6,"bloomThreshold":0.55,"vignette":0.5,"saturation":1.08,"contrast":1,"brightness":1.02,"fringing":0.04,"sharpen":0.15,"tonemap":"aces"},"about":"A slowly turning stack of glowing blocks under the logo."},{"id":"s_c4ohqsv","name":"Play","mode":"3d","look":"night","objects":[{"id":"o_aafxapr","name":"Camera","kind":"camera","parent":null,"position":[0,19.5,11.6],"rotation":[-58,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":false,"orthoHeight":8,"near":0.5,"far":600,"main":true,"clearColor":"#07051C"}},{"id":"o_xq96ijt","name":"Sun light","kind":"light","parent":null,"position":[0,15,0],"rotation":[-62,28,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF1E0","intensity":1.7,"shadows":true}},{"id":"o_uc8z1qs","name":"Pink light","kind":"light","parent":null,"position":[-6,7,-4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#FF5FCB","intensity":1.3,"shadows":false,"range":12}},{"id":"o_gsy6phg","name":"Cyan light","kind":"light","parent":null,"position":[6,7,2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#22D3EE","intensity":1.3,"shadows":false,"range":12}},{"id":"o_o4ha8k5","name":"Under glow","kind":"primitive","parent":null,"position":[0,-0.62,-1.5],"rotation":[0,0,0],"scale":[9.4,0.1,9.4],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#2A1460","emissive":"#3A1C8C","gloss":0.6},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_4m068lf","name":"Board","kind":"primitive","parent":null,"position":[0,-0.32,-1.5],"rotation":[0,0,0],"scale":[8.7,0.5,8.7],"visible":true,"tags":[],"behaviours":[{"id":"b_j5zkqbv","kind":"script","ref":"scr_iv7ukq5","name":"Block Burst","on":true,"settings":{"lift":1.8}}],"render":{"primitive":"box","material":{"color":"#0E1238","gloss":0.7,"metalness":0.2},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1},"about":"The board base. Its script runs the whole puzzle: cells at x -3.5..3.5, z -5..2."},{"id":"o_68x5dvg","name":"Rim far","kind":"primitive","parent":null,"position":[0,-0.02,-5.92],"rotation":[0,0,0],"scale":[8.96,0.14,0.14],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#A66CFF","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_jyt219x","name":"Rim near","kind":"primitive","parent":null,"position":[0,-0.02,2.92],"rotation":[0,0,0],"scale":[8.96,0.14,0.14],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#22D3EE","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_d0rwijf","name":"Rim left","kind":"primitive","parent":null,"position":[-4.42,-0.02,-1.5],"rotation":[0,0,0],"scale":[0.14,0.14,8.96],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF5FCB","emissive":"#FF5FCB","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_v6yhcd9","name":"Rim right","kind":"primitive","parent":null,"position":[4.42,-0.02,-1.5],"rotation":[0,0,0],"scale":[0.14,0.14,8.96],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#4F7CFF","emissive":"#4F7CFF","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_we6w7o5","name":"Tray","kind":"primitive","parent":null,"position":[0,-0.15,4.4],"rotation":[0,0,0],"scale":[9.2,0.22,3.3],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#141A4A","gloss":0.5,"metalness":0.1},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1},"about":"The tray the three pieces wait on."},{"id":"o_ci7x4sl","name":"Tray rim","kind":"primitive","parent":null,"position":[0,-0.02,6.07],"rotation":[0,0,0],"scale":[9.3,0.1,0.1],"visible":true,"tags":["rim"],"behaviours":[],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#22D3EE","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_xb1mqqf","name":"Cell","kind":"primitive","parent":null,"position":[9,0,0],"rotation":[0,0,0],"scale":[0.94,0.14,0.94],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#1B2160","emissive":"#151A55","gloss":0.75,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1},"about":"Template: one empty board cell. The script spawns 64 copies."},{"id":"o_830or7t","name":"Block","kind":"primitive","parent":null,"position":[9,0.35,2],"rotation":[0,0,0],"scale":[0.9,0.55,0.9],"visible":false,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FFFFFF","gloss":0.85,"metalness":0.05,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1},"about":"Template: one block of a piece. The script spawns and colours copies."},{"id":"o_0ke3ra1","name":"Floater 1","kind":"primitive","parent":null,"position":[-6.2,-2.5,-9],"rotation":[0,0,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_5rzhrvj","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-14,"axis":"x"}},{"id":"b_vvql1fi","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.35}}],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#4d1721","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_ixtwia1","name":"Floater 2","kind":"primitive","parent":null,"position":[6.4,-1.5,-10.5],"rotation":[37,53,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_fy6z6f4","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":18,"axis":"y"}},{"id":"b_e9gxdn5","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.39999999999999997}}],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#4d3008","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_mqqme3b","name":"Floater 3","kind":"primitive","parent":null,"position":[-3.5,-4,-14],"rotation":[74,16,0],"scale":[1.4,1.4,1.4],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_1xu2fy5","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-22,"axis":"y"}},{"id":"b_gwmx5tf","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.44999999999999996}}],"render":{"primitive":"box","material":{"color":"#FFD60A","emissive":"#4d4003","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_jmwdrdd","name":"Floater 4","kind":"primitive","parent":null,"position":[5,-3.5,-15.5],"rotation":[21,69,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_m3zpdrw","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":26,"axis":"x"}},{"id":"b_ms7ds0z","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.5}}],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#124228","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_ehul4tg","name":"Floater 5","kind":"primitive","parent":null,"position":[-7.4,-5.5,-16.5],"rotation":[58,32,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_tdf4q32","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-30,"axis":"y"}},{"id":"b_dzfcg33","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.55}}],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0a3f47","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_adp0ddf","name":"Floater 6","kind":"primitive","parent":null,"position":[-3.4,-5,8.6],"rotation":[5,85,0],"scale":[1.4,1.4,1.4],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_lhtlm7i","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":34,"axis":"y"}},{"id":"b_l35iykc","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.6}}],"render":{"primitive":"box","material":{"color":"#4F7CFF","emissive":"#18254d","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_3kxgbn9","name":"Floater 7","kind":"primitive","parent":null,"position":[3.7,-4.5,9.4],"rotation":[42,48,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_3wblchj","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-38,"axis":"x"}},{"id":"b_to6dlup","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.65}}],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#32204d","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}}],"rules":[{"id":"r_pet7ro5","name":"Start sound","on":true,"when":[{"type":"sceneStart","params":{}}],"then":[{"type":"playSound","params":{"preset":"select","volume":0.5}}],"group":"scene"}],"hud":["sc_vu1ywuz"],"gravity":9.81,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#07051C","horizon":"#3A1A78","ambient":"#424A8C","sun":"#FFF1E0","sunIntensity":1.7,"shadows":true,"fog":false,"exposure":1.15,"toneMapping":"aces"},"post":{"enabled":true,"bloom":0.6,"bloomThreshold":0.55,"vignette":0.5,"saturation":1.08,"contrast":1,"brightness":1.02,"fringing":0.04,"sharpen":0.15,"tonemap":"aces"},"about":"An 8 by 8 board lying flat (cells 1 m apart at x -3.5..3.5, z -5..2) seen from above at an angle, and a tray of three pieces at z 4.4."},{"id":"s_4fujwl1","name":"Game over","mode":"3d","look":"night","objects":[{"id":"o_oa93kyv","name":"Camera","kind":"camera","parent":null,"position":[0,19.5,11.6],"rotation":[-58,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"camera":{"fov":50,"ortho":false,"orthoHeight":8,"near":0.5,"far":600,"main":true,"clearColor":"#07051C"}},{"id":"o_n0h1vmi","name":"Sun light","kind":"light","parent":null,"position":[0,15,0],"rotation":[-62,28,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"directional","color":"#FFF1E0","intensity":1.7,"shadows":true}},{"id":"o_ztf4l0w","name":"Pink light","kind":"light","parent":null,"position":[-6,7,-4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#FF5FCB","intensity":1.3,"shadows":false,"range":12}},{"id":"o_57ogeii","name":"Cyan light","kind":"light","parent":null,"position":[6,7,2],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"light":{"type":"point","color":"#22D3EE","intensity":1.3,"shadows":false,"range":12}},{"id":"o_jd1pug8","name":"Pad","kind":"primitive","parent":null,"position":[0,-0.25,0.4],"rotation":[0,0,0],"scale":[4.6,0.3,4.6],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#1A2266","gloss":0.7,"metalness":0.2},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_90wkd4q","name":"Pad rim","kind":"primitive","parent":null,"position":[0,-0.42,0.4],"rotation":[0,0,0],"scale":[4.9,0.08,4.9],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF5FCB","emissive":"#FF5FCB","gloss":0.6},"castShadows":false,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_0azv4l1","name":"Tower","kind":"group","parent":null,"position":[0,0,0.4],"rotation":[0,0,0],"scale":[1.7,1.7,1.7],"visible":true,"tags":[],"behaviours":[{"id":"b_4zd4i7c","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-22,"axis":"y"}}]},{"id":"o_wisrdrg","name":"Tower block 1","kind":"primitive","parent":"o_0azv4l1","position":[0,0.3,0],"rotation":[0,0,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#661f2c","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_lv23dz9","name":"Tower block 2","kind":"primitive","parent":"o_0azv4l1","position":[0,0.9199999999999999,0],"rotation":[0,18,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#185835","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_eagh6v9","name":"Tower block 3","kind":"primitive","parent":"o_0azv4l1","position":[0,1.54,0],"rotation":[0,36,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#A66CFF","emissive":"#422b66","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_8iz2lu1","name":"Tower block 4","kind":"primitive","parent":"o_0azv4l1","position":[0,2.1599999999999997,0],"rotation":[0,54,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#66400b","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_yuy0bq9","name":"Tower block 5","kind":"primitive","parent":"o_0azv4l1","position":[0,2.78,0],"rotation":[0,72,0],"scale":[0.95,0.58,0.95],"visible":true,"tags":[],"behaviours":[],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0e545f","gloss":0.85,"texture":"a_95384h5"},"castShadows":true,"receiveShadows":true},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_s9nofo5","name":"Celebrate","kind":"marker","parent":null,"position":[0,3.5,0.4],"rotation":[0,0,0],"scale":[1,1,1],"visible":true,"tags":[],"behaviours":[],"marker":{"tag":"celebrate","color":"#FFD60A"}},{"id":"o_fs8cv27","name":"Floater 1","kind":"primitive","parent":null,"position":[-5.5,-1.5,-7],"rotation":[0,0,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_xt25f24","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-14,"axis":"x"}},{"id":"b_jl73xx7","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.35}}],"render":{"primitive":"box","material":{"color":"#FF4D6D","emissive":"#4d1721","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_q3ibisz","name":"Floater 2","kind":"primitive","parent":null,"position":[5.6,-1,-8],"rotation":[37,53,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_48o2rc5","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":18,"axis":"y"}},{"id":"b_88v54gx","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.39999999999999997}}],"render":{"primitive":"box","material":{"color":"#FF9F1C","emissive":"#4d3008","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_2nmp7o1","name":"Floater 3","kind":"primitive","parent":null,"position":[-3.2,-3.5,-12],"rotation":[74,16,0],"scale":[1.4,1.4,1.4],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_z6096ur","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-22,"axis":"y"}},{"id":"b_ckathsv","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.44999999999999996}}],"render":{"primitive":"box","material":{"color":"#FFD60A","emissive":"#4d4003","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_96b7lfv","name":"Floater 4","kind":"primitive","parent":null,"position":[3.6,-2.5,-11.5],"rotation":[21,69,0],"scale":[0.9,0.9,0.9],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_h2doaik","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":26,"axis":"x"}},{"id":"b_fge9al6","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.5}}],"render":{"primitive":"box","material":{"color":"#3DDC84","emissive":"#124228","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}},{"id":"o_i349r9s","name":"Floater 5","kind":"primitive","parent":null,"position":[0,-4.5,-15],"rotation":[58,32,0],"scale":[1.15,1.15,1.15],"visible":true,"tags":["decor"],"behaviours":[{"id":"b_cpjr468","kind":"builtin","ref":"spin","name":"Spin","on":true,"settings":{"speed":-30,"axis":"y"}},{"id":"b_dda0ju1","kind":"builtin","ref":"bob","name":"Hover","on":true,"settings":{"height":0.35,"speed":0.55}}],"render":{"primitive":"box","material":{"color":"#22D3EE","emissive":"#0a3f47","gloss":0.85,"texture":"a_95384h5"},"castShadows":false,"receiveShadows":false},"physics":{"body":"none","shape":"box","mass":1,"bounce":0.3,"friction":0.5,"drag":0,"gravityScale":1}}],"rules":[{"id":"r_dy312vn","name":"New best","on":true,"when":[{"type":"sceneStart","params":{}},{"type":"varCompare","params":{"name":"newBest","op":"eq","value":true}}],"then":[{"type":"popText","params":{"text":"New best!","at":"celebrate","color":"#FFD60A","size":1.1,"lift":2}},{"type":"burst","params":{"at":"celebrate","color":"#FFD60A","color2":"#FF5FCB","count":90,"speed":6,"shape":"star"}},{"type":"playSound","params":{"preset":"cheer","volume":0.8}},{"type":"shake","params":{"strength":0.3,"seconds":0.4}}],"group":"scene"},{"id":"r_1fzguo6","name":"Confetti","on":true,"when":[{"type":"every","params":{"seconds":1.3}},{"type":"varCompare","params":{"name":"newBest","op":"eq","value":true}}],"then":[{"type":"burst","params":{"at":"celebrate","color":"#22D3EE","color2":"#A66CFF","count":40,"speed":4,"shape":"square"}}],"group":"scene"}],"hud":["sc_rqxf2nb"],"gravity":9.81,"floorY":null,"transition":"fade","lookOverrides":{"sky":"#07051C","horizon":"#3A1A78","ambient":"#424A8C","sun":"#FFF1E0","sunIntensity":1.7,"shadows":true,"fog":false,"exposure":1.15,"toneMapping":"aces"},"post":{"enabled":true,"bloom":0.7,"bloomThreshold":0.55,"vignette":0.5,"saturation":1.05,"contrast":1,"brightness":1.02,"fringing":0.04,"sharpen":0.15,"tonemap":"aces"}}],"screens":[{"id":"sc_vu1ywuz","name":"Score","kind":"hud","elements":[{"id":"e_iyg4qoc","type":"text","text":"{score}","anchor":"top","size":"huge"},{"id":"e_zqfovs4","type":"text","text":"Best {bestScore}","anchor":"top","size":"small","color":"#FFD60A","showWhen":{"name":"feedMode","op":"eq","value":""}},{"id":"e_z1b2q36","type":"button","text":"Pause","anchor":"top","align":"right","style":"ghost","actions":[{"type":"playSound","params":{"preset":"click"}},{"type":"showScreen","params":{"screen":"Pause"}}]}],"pausesGame":false},{"id":"sc_a5r8b7i","name":"Pause","kind":"overlay","elements":[{"id":"e_u590t7e","type":"text","text":"Paused","anchor":"center","size":"big"},{"id":"e_0n8zfcm","type":"text","text":"Score {score}","anchor":"center"},{"id":"e_nkam7kt","type":"button","text":"Resume","anchor":"center","actions":[{"type":"hideScreen","params":{"screen":"Pause"}}]},{"id":"e_o1t5xyt","type":"button","text":"Restart","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"restartScene","params":{}}]},{"id":"e_fom2q5v","type":"button","text":"Menu","anchor":"center","style":"ghost","actions":[{"type":"hideScreen","params":{"screen":"Pause"}},{"type":"goToScene","params":{"scene":"Main menu"}}]}],"background":"rgba(10,7,38,0.78)","pausesGame":true},{"id":"sc_szbx33k","name":"Menu screen","kind":"hud","elements":[{"id":"e_1oe9zud","type":"image","image":"a_rtehsj0","text":"Block Burst","anchor":"top"},{"id":"e_sw7ozqv","type":"text","text":"Drag the pieces onto the board. Fill rows and columns to burst them.","anchor":"bottom","size":"small"},{"id":"e_9xl9e9d","type":"button","text":"Play","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_0awim3y","type":"text","text":"Best {bestScore}","anchor":"bottom","size":"small","color":"#FFD60A"}],"pausesGame":false},{"id":"sc_rqxf2nb","name":"Game over screen","kind":"hud","elements":[{"id":"e_mjolqow","type":"text","text":"Game over","anchor":"top","size":"big"},{"id":"e_exddrh3","type":"text","text":"{score}","anchor":"top","size":"huge"},{"id":"e_b01sz3k","type":"text","text":"Best {bestScore} · {lines} lines","anchor":"top","size":"small","color":"#FFD60A"},{"id":"e_cipglad","type":"button","text":"Play again","anchor":"bottom","size":"big","actions":[{"type":"playSound","params":{"preset":"select"}},{"type":"goToScene","params":{"scene":"Play"}}]},{"id":"e_is6do38","type":"button","text":"Menu","anchor":"bottom","style":"ghost","actions":[{"type":"goToScene","params":{"scene":"Main menu"}}]}],"pausesGame":false}],"variables":[{"name":"score","type":"number","value":0,"saved":false},{"name":"bestScore","type":"number","value":0,"saved":true},{"name":"lines","type":"number","value":0,"saved":false},{"name":"combo","type":"number","value":0,"saved":false},{"name":"newBest","type":"boolean","value":false,"saved":false}],"assets":[{"id":"a_95384h5","name":"Block tile","kind":"image","source":"library","bytes":1746,"meta":{"width":256,"height":256,"url":"library/block-tile.webp","generated":"higgsfield"},"createdAt":1796690903571,"mime":"image/webp"},{"id":"a_rtehsj0","name":"Block Burst logo","kind":"image","source":"library","bytes":66540,"meta":{"width":640,"height":421,"url":"library/blockburst-logo.webp","generated":"higgsfield"},"createdAt":1796690903571,"mime":"image/webp"}],"scripts":[{"id":"scr_iv7ukq5","name":"Block Burst","from":"developer","lang":"js","source":"// Block Burst 3D: the whole puzzle in one behaviour, written against the engine API.\n// The board lies flat (x right, z towards the player); pieces float above it while you drag.\nconst COLORS = [\"#FF4D6D\", \"#FF9F1C\", \"#FFD60A\", \"#3DDC84\", \"#22D3EE\", \"#4F7CFF\", \"#A66CFF\", \"#FF5FCB\"];\nconst EMPTY = \"#1B2160\";\nconst EMPTY_GLOW = \"#3D4BC7\";\nconst DIM = \"#4A4F66\";\nconst SHAPES = [\n  [[0,0]],\n  [[0,0],[1,0]], [[0,0],[0,1]],\n  [[0,0],[1,0],[2,0]], [[0,0],[0,1],[0,2]],\n  [[0,0],[1,0],[2,0],[3,0]], [[0,0],[0,1],[0,2],[0,3]],\n  [[0,0],[1,0],[2,0],[3,0],[4,0]], [[0,0],[0,1],[0,2],[0,3],[0,4]],\n  [[0,0],[1,0],[0,1],[1,1]],\n  [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],\n  [[0,0],[0,1],[1,1]], [[1,0],[0,1],[1,1]], [[0,0],[1,0],[0,1]], [[0,0],[1,0],[1,1]],\n  [[0,0],[0,1],[0,2],[1,2]], [[1,0],[1,1],[1,2],[0,2]], [[0,0],[1,0],[0,1],[0,2]], [[0,0],[1,0],[1,1],[1,2]],\n  [[0,0],[1,0],[2,0],[1,1]], [[1,0],[0,1],[1,1],[2,1]], [[0,0],[0,1],[1,1],[0,2]], [[1,0],[0,1],[1,1],[1,2]],\n  [[0,0],[1,0],[1,1],[2,1]], [[1,0],[2,0],[0,1],[1,1]],\n  [[0,0],[0,1],[0,2],[1,2],[2,2]], [[2,0],[2,1],[0,2],[1,2],[2,2]], [[0,0],[1,0],[2,0],[0,1],[0,2]], [[0,0],[1,0],[2,0],[2,1],[2,2]],\n];\nconst N = 8, LEFT = -3.5, FAR = -5.0;          // cell (c, r) sits at x = LEFT + c, z = FAR + r\nconst BLOCK = [0.9, 0.55, 0.9], BLOCK_Y = 0.35;\nconst TRAY_Z = 4.4, TRAY_X = [-2.9, 0, 2.9], TRAY_SCALE = 0.5, TRAY_Y = 0.45;\nconst HOLD_Y = 1.3;                              // how high a dragged piece floats\nconst VIEW_HALF_WIDTH = 5.6;                     // the camera fits this much either side of the board\n\n// ---- small helpers ----\nfunction rgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }\nfunction mix(a, b, t) {\n  const x = rgb(a), y = rgb(b);\n  return \"#\" + x.map((v, i) => Math.round((v + (y[i] - v) * t) * 255).toString(16).padStart(2, \"0\")).join(\"\");\n}\nfunction mats(a) { const r = (a.built.visual || a.built.entity).render; return r ? r.meshInstances.map((mi) => mi.material) : []; }\n/** Base colour plus a glow of the same colour (bloom picks the glow up). */\nfunction paint(a, hex, glow) {\n  a.setColor(hex);\n  setGlow(a, hex, glow);\n}\nfunction setGlow(a, hex, k) {\n  const c = rgb(hex);\n  for (const m of mats(a)) {\n    m.emissive.set(c[0] * k, c[1] * k, c[2] * k);\n    // The bevel texture arrives a moment after a spawn: let the glow follow it once it is there.\n    if (m.diffuseMap && m.emissiveMap !== m.diffuseMap) m.emissiveMap = m.diffuseMap;\n    m.update();\n  }\n}\nfunction cellPos(c, r) { return [LEFT + c, BLOCK_Y, FAR + r]; }\nfunction sizeOf(shape) { let w = 0, h = 0; for (const [x, y] of shape) { w = Math.max(w, x + 1); h = Math.max(h, y + 1); } return [w, h]; }\nfunction fits(st, shape, c0, r0) {\n  for (const [x, y] of shape) { const c = c0 + x, r = r0 + y; if (c < 0 || r < 0 || c >= N || r >= N || st.grid[r][c]) return false; }\n  return true;\n}\nfunction anyFit(st, shape) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (fits(st, shape, c, r)) return true; return false; }\n\n// ---- tray ----\nfunction trayPoint(piece, i) {\n  const [x, y] = piece.shape[i];\n  return [TRAY_X[piece.slot] + (x - (piece.w - 1) / 2) * TRAY_SCALE, TRAY_Y, TRAY_Z + (y - (piece.h - 1) / 2) * TRAY_SCALE];\n}\nfunction toTray(piece, game, fresh) {\n  const s = BLOCK.map((v) => v * TRAY_SCALE);\n  piece.blocks.forEach((b, i) => {\n    const p = trayPoint(piece, i);\n    if (fresh) {\n      b.setPosition(p[0], -1.2, p[2]); b.setScale(0.01, 0.01, 0.01); b.setRotation(0, 90, 0);\n      game.wait(i * 0.035 + piece.slot * 0.09, () => game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.45, { ease: \"back\" }));\n    } else game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.25, { ease: \"out\" });\n  });\n}\nfunction dim(piece, on) {\n  if (piece.dim === on) return;\n  piece.dim = on;\n  for (const b of piece.blocks) paint(b, on ? DIM : piece.color, on ? 0 : 0.35);\n}\nfunction deal(st, game) {\n  for (let s = 0; s < 3; s++) {\n    let shape = game.pick(SHAPES);\n    for (let tries = 0; tries < 30 && !anyFit(st, shape); tries++) shape = game.pick(SHAPES);\n    const [w, h] = sizeOf(shape);\n    const color = game.pick(COLORS);\n    const blocks = shape.map(() => { const b = game.spawn(\"Block\", [0, -2, TRAY_Z]); paint(b, color, 0.35); st.fresh.push(b); return b; });\n    st.tray[s] = { slot: s, shape, color, blocks, w, h, dim: false };\n    toTray(st.tray[s], game, true);\n  }\n  game.sound(\"pop\", 0.4);\n}\n\n// ---- ghost preview ----\nfunction setGhost(st, piece, target) {\n  const key = target ? target.join(\",\") : \"\";\n  if (key === st.ghostKey) return;\n  for (const [c, r] of st.ghost) paint(st.cells[r][c], EMPTY, 0.25);\n  st.ghost = [];\n  st.ghostKey = key;\n  st.ghostColor = piece ? piece.color : null;\n  if (!target) return;\n  for (const [x, y] of piece.shape) { const c = target[0] + x, r = target[1] + y; st.ghost.push([c, r]); }\n}\n\n// ---- dragging ----\nfunction follow(st, game, p) {\n  const piece = st.drag;\n  // The piece sits a little above the finger so it is not hidden under it.\n  const ax = p.world[0], az = p.world[2] - st.lift;\n  const c0 = Math.round(ax - (piece.w - 1) / 2 - LEFT);\n  const r0 = Math.round(az - (piece.h - 1) / 2 - FAR);\n  // Held straight above where it would land: the camera's angle shows the ghost just below it.\n  piece.blocks.forEach((b, i) => {\n    const [x, y] = piece.shape[i];\n    b.setPosition(ax + x - (piece.w - 1) / 2, HOLD_Y, az + y - (piece.h - 1) / 2);\n    b.setScale(BLOCK[0] * 1.04, BLOCK[1] * 1.04, BLOCK[2] * 1.04);\n  });\n  st.target = fits(st, piece.shape, c0, r0) ? [c0, r0] : null;\n  setGhost(st, piece, st.target);\n}\n\n// ---- clearing lines ----\nfunction clearLines(st, game) {\n  const rows = [], cols = [];\n  for (let r = 0; r < N; r++) if (st.grid[r].every(Boolean)) rows.push(r);\n  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N; r++) if (!st.grid[r][c]) { full = false; break; } if (full) cols.push(c); }\n  const lines = rows.length + cols.length;\n  if (!lines) { st.combo = 0; game.set(\"combo\", 0); return; }\n  st.combo += 1;\n  game.set(\"combo\", st.combo);\n  const doomed = new Map();\n  for (const r of rows) for (let c = 0; c < N; c++) doomed.set(r * N + c, [c, r]);\n  for (const c of cols) for (let r = 0; r < N; r++) doomed.set(r * N + c, [c, r]);\n  let i = 0, sx = 0, sz = 0;\n  for (const [c, r] of doomed.values()) {\n    const cell = st.grid[r][c];\n    st.grid[r][c] = null;\n    const p = cellPos(c, r);\n    sx += p[0]; sz += p[2];\n    game.wait(0.12 + i++ * 0.022, () => {\n      setGlow(cell.block, \"#FFFFFF\", 2.2);\n      game.tween(cell.block, { position: [p[0], 1.1, p[2]], scale: [1.15, 0.8, 1.15] }, 0.1, { ease: \"out\", then: () => {\n        game.burst([p[0], 1.1, p[2]], { color: cell.color, color2: \"#FFFFFF\", count: 10, speed: 5, size: 0.16, shape: \"square\", gravity: 12, life: 0.8 });\n        game.tween(cell.block, { position: [p[0], 2.2, p[2]], scale: 0.01, rotation: [game.random(-180, 180), game.random(-180, 180), 0] }, 0.22, { ease: \"in\", then: () => cell.block.destroy() });\n      } });\n      const glowCell = st.cells[r][c];\n      paint(glowCell, mix(cell.color, EMPTY, 0.3), 1.4);\n      game.wait(0.35, () => paint(glowCell, EMPTY, 0.25));\n    });\n  }\n  const n = doomed.size;\n  const points = lines * 10 * st.combo + (lines > 1 ? lines * lines * 5 : 0);\n  game.add(\"score\", points);\n  game.add(\"lines\", lines);\n  const center = [sx / n, 1.8, sz / n];\n  game.popText(\"+\" + points, center, { color: \"#FFFFFF\", size: 0.95 });\n  if (st.combo > 1) game.popText(\"Combo x\" + st.combo, [center[0], 2.9, center[2] - 0.6], { color: \"#FFD60A\", size: 0.8 });\n  if (lines >= 2) game.popText(lines >= 4 ? \"Unbelievable!\" : lines === 3 ? \"Amazing!\" : \"Great!\", [0, 3.2, FAR - 1], { color: \"#FF5FCB\", size: 1.1, life: 1.2 });\n  game.wait(0.12, () => {\n    game.shake(Math.min(0.8, 0.16 + 0.12 * lines + 0.05 * st.combo), 0.25 + 0.08 * lines);\n    if (game.postPulse) game.postPulse({ bloom: 0.8 + 0.5 * lines + 0.2 * st.combo, fringing: 0.25 * lines, saturation: 0.15 }, 0.45 + 0.1 * lines);\n    if (lines >= 3) game.flash(\"#FFFFFF\", 0.3);\n  });\n  game.sound(lines >= 2 || st.combo > 1 ? \"combo\" : \"clear\", 0.85);\n  game.vibrate(lines >= 2 ? 70 : 35);\n  if (st.grid.every((row) => row.every((x) => !x))) {\n    game.add(\"score\", 300);\n    game.wait(0.6, () => {\n      game.popText(\"Board clear! +300\", [0, 2.6, FAR + 3.5], { color: \"#3DDC84\", size: 1, life: 1.4 });\n      game.flash(\"#3DDC84\", 0.5); game.shake(0.6, 0.5); game.sound(\"cheer\", 0.7);\n      if (game.postPulse) game.postPulse({ bloom: 2.5, saturation: 0.3 }, 1);\n      for (let k = 0; k < 6; k++) game.wait(k * 0.08, () => game.burst([game.random(-3, 3), 1, FAR + game.random(1, 6)], { color: game.pick(COLORS), color2: \"#FFFFFF\", count: 30, speed: 6, shape: \"star\" }));\n    });\n  }\n}\n\nfunction checkOver(st, game) {\n  const left = st.tray.filter(Boolean);\n  if (!left.length) return;\n  let anyMove = false;\n  for (const piece of left) { const ok = anyFit(st, piece.shape); dim(piece, !ok); if (ok) anyMove = true; }\n  if (anyMove) return;\n  st.over = true;\n  const score = Number(game.get(\"score\") ?? 0);\n  if (score > Number(game.get(\"bestScore\") ?? 0)) { game.set(\"bestScore\", score); game.set(\"newBest\", true); }\n  game.sound(\"over\", 0.8);\n  game.shake(0.35, 0.45);\n  game.popText(\"No more moves\", [0, 2.6, FAR + 3.5], { color: \"#FF4D6D\", size: 0.95, life: 1.6 });\n  if (game.setPost) game.setPost({ saturation: 0.35, vignette: 0.75 });\n  let k = 0;\n  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {\n    const cell = st.grid[r][c];\n    if (cell) game.wait(k++ * 0.012, () => { paint(cell.block, DIM, 0); game.tween(cell.block, { position: [LEFT + c, BLOCK_Y - 0.15, FAR + r] }, 0.3, { ease: \"out\" }); });\n  }\n  // In a game feed the run is over here (the feed shows its own end card).\n  game.wait(2.1, () => { if (game.feed.mode) game.feed.over(); else game.goToScene(\"Game over\"); });\n}\n\n// ---- in a game feed ----\n// The drag up from the tray is the feed's swipe there: a piece is tapped, then the board where it goes.\nfunction pick(st, game, piece) {\n  st.drag = piece; st.target = null;\n  setGhost(st, null, null);\n  const s = BLOCK.map((v) => v * TRAY_SCALE * 1.25);\n  piece.blocks.forEach((b, i) => { const p = trayPoint(piece, i); b.setPosition(p[0], p[1] + 0.6, p[2]); b.setScale(s[0], s[1], s[2]); });\n  game.sound(\"select\", 0.45);\n}\nfunction unpick(st, game) {\n  const piece = st.drag;\n  st.drag = null; st.target = null;\n  setGhost(st, null, null);\n  if (piece) toTray(piece, game, false);\n}\nfunction trayPieceAt(st, w) {\n  for (const piece of st.tray) if (piece && !piece.dim && Math.abs(w[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(w[2] - TRAY_Z) < 1.9) return piece;\n  return null;\n}\n/** A tap with a piece picked: another piece in the tray swaps it; on the board it lands centred there (or one cell off). */\nfunction tapAt(st, game, w) {\n  const other = trayPieceAt(st, w);\n  if (other) { const was = st.drag; unpick(st, game); if (other !== was) pick(st, game, other); else game.sound(\"click\", 0.3); return; }\n  const piece = st.drag;\n  const c0 = Math.round(w[0] - (piece.w - 1) / 2 - LEFT), r0 = Math.round(w[2] - (piece.h - 1) / 2 - FAR);\n  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {\n    if (fits(st, piece.shape, c0 + dc, r0 + dr)) { st.target = [c0 + dc, r0 + dr]; drop(st, game); return; }\n  }\n  game.sound(\"click\", 0.3);\n}\n/** Rows and columns that would be full with the piece at (c0, r0). */\nfunction linesWith(st, shape, c0, r0) {\n  const on = (c, r) => !!st.grid[r][c] || shape.some(([x, y]) => c0 + x === c && r0 + y === r);\n  let n = 0;\n  for (let r = 0; r < N; r++) { let full = true; for (let c = 0; c < N && full; c++) full = on(c, r); if (full) n++; }\n  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N && full; r++) full = on(c, r); if (full) n++; }\n  return n;\n}\n/** The feed's preview card plays itself: the placement that clears the most lines, else one that hugs walls and blocks. */\nfunction bestMove(st) {\n  let best = null;\n  for (const piece of st.tray) {\n    if (!piece || piece.dim) continue;\n    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {\n      if (!fits(st, piece.shape, c, r)) continue;\n      let touch = 0;\n      for (const [x, y] of piece.shape) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {\n        const cc = c + x + dx, rr = r + y + dy;\n        if (cc < 0 || rr < 0 || cc >= N || rr >= N || st.grid[rr][cc]) touch++;\n      }\n      const score = linesWith(st, piece.shape, c, r) * 100 + touch - piece.shape.length * 0.5 + Math.random() * 0.8;\n      if (!best || score > best.score) best = { piece, c, r, score };\n    }\n  }\n  return best;\n}\nfunction demoStep(st, game, dt) {\n  if (st.over) return;\n  const b = st.bot;\n  if (!b) {\n    st.botWait -= dt;\n    if (st.botWait > 0 || st.drag) return;\n    const m = bestMove(st);\n    if (!m) return;\n    const from = [TRAY_X[m.piece.slot], 0, TRAY_Z];\n    const to = [m.c + (m.piece.w - 1) / 2 + LEFT, 0, m.r + (m.piece.h - 1) / 2 + FAR + st.lift];\n    st.bot = { from, to, t: 0 };\n    st.drag = m.piece;\n    game.sound(\"select\", 0.45);\n    follow(st, game, { world: from });\n    return;\n  }\n  b.t = Math.min(1, b.t + dt / 0.45);\n  const e = b.t * b.t * (3 - 2 * b.t);\n  follow(st, game, { world: [b.from[0] + (b.to[0] - b.from[0]) * e, 0, b.from[2] + (b.to[2] - b.from[2]) * e] });\n  if (b.t >= 1) { st.bot = null; drop(st, game); st.botWait = 0.35 + Math.random() * 0.35; }\n}\n\nfunction drop(st, game) {\n  const piece = st.drag;\n  st.drag = null;\n  const target = st.target;\n  st.target = null;\n  setGhost(st, null, null);\n  if (!target) { toTray(piece, game, false); game.sound(\"click\", 0.3); return; }\n  piece.blocks.forEach((b, i) => {\n    const [x, y] = piece.shape[i];\n    const c = target[0] + x, r = target[1] + y;\n    st.grid[r][c] = { block: b, color: piece.color };\n    const p = cellPos(c, r);\n    // Fall onto the cell, squash, then settle.\n    game.tween(b, { position: p, scale: BLOCK }, 0.13, { ease: \"in\", then: () => {\n      b.setScale(BLOCK[0] * 1.14, BLOCK[1] * 0.62, BLOCK[2] * 1.14);\n      game.tween(b, { scale: BLOCK }, 0.24, { ease: \"back\" });\n      if (i === 0) { game.shake(0.07, 0.12); game.sound(\"place\", 0.7); game.vibrate(12); }\n      game.burst([p[0], 0.1, p[2]], { color: mix(piece.color, \"#FFFFFF\", 0.5), count: 4, speed: 1.6, size: 0.08, gravity: 3, life: 0.4 });\n    } });\n  });\n  st.tray[piece.slot] = null;\n  game.add(\"score\", piece.blocks.length);\n  game.wait(0.14, () => {\n    clearLines(st, game);\n    if (st.tray.every((t) => !t)) game.wait(0.25, () => { deal(st, game); game.wait(0.05, () => checkOver(st, game)); });\n    else checkOver(st, game);\n  });\n}\n\nbehaviour(\"Block Burst\", {\n  settings: { lift: 1.8 },\n  start(me, game) {\n    // Fit the board to the screen width: narrow phones get a wider view.\n    const cam = game.camera;\n    this.camPos = cam ? cam.position : [0, 20, 12];\n    if (cam && cam.entity.camera) {\n      const target = [0, 0, -0.6];\n      const d = Math.hypot(this.camPos[0] - target[0], this.camPos[1] - target[1], this.camPos[2] - target[2]);\n      const aspect = Math.max(0.3, game.screen.width / Math.max(1, game.screen.height));\n      // In a feed the Skip tab (52 px) lies on the right edge beside the board's lower corner: the board gets the\n      // width left of it, so no cell is under the tab.\n      const w = game.screen.width, beside = game.feed.mode === \"play\" && aspect < 0.8;\n      const view = beside ? VIEW_HALF_WIDTH * 0.88 * w / (w - 64) : VIEW_HALF_WIDTH;\n      if (beside) cam.setPosition(this.camPos[0] + 26 * 2 * 1.06 * view / w, this.camPos[1], this.camPos[2]);\n      const half = Math.atan(view / d);\n      const vfov = 2 * Math.atan(Math.tan(half) / aspect) * 180 / Math.PI;\n      cam.entity.camera.fov = Math.max(34, Math.min(64, vfov));\n    }\n    this.grid = []; this.cells = [];\n    for (let r = 0; r < N; r++) {\n      this.grid.push(new Array(N).fill(null));\n      this.cells.push([]);\n      for (let c = 0; c < N; c++) {\n        const p = cellPos(c, r);\n        const cell = game.spawn(\"Cell\", [p[0], -0.6, p[2]]);\n        paint(cell, EMPTY, 0.25);\n        cell.setScale(0.01, 0.01, 0.01);\n        game.wait((r + c) * 0.025, () => game.tween(cell, { position: [p[0], 0, p[2]], scale: [0.94, 0.14, 0.94] }, 0.4, { ease: \"back\" }));\n        this.cells[r].push(cell);\n      }\n    }\n    this.rims = game.byTag(\"rim\");\n    this.tray = [null, null, null];\n    this.ghost = []; this.ghostKey = \"\"; this.ghostColor = null; this.fresh = [];\n    this.drag = null; this.target = null; this.combo = 0; this.over = false; this.t = 0;\n    game.set(\"score\", 0); game.set(\"combo\", 0); game.set(\"lines\", 0); game.set(\"newBest\", false);\n    game.wait(0.55, () => deal(this, game));\n    this.bot = null; this.botWait = 0.4; this.press = null;\n    if (game.feed.mode === \"play\") game.wait(1.1, () => game.popText(\"Tap a piece, then tap the board\", [0, 1.2, 0], { color: \"#FFFFFF\", size: 0.44, life: 2.4 }));\n  },\n  update(me, game, dt) {\n    this.t += dt;\n    if (game.feed.mode === \"preview\") demoStep(this, game, dt);\n    // Freshly spawned blocks: once their bevel texture is in, make the glow follow it.\n    if (this.fresh.length) {\n      const keep = [];\n      for (const b of this.fresh) { const m = mats(b)[0]; if (b.dead) continue; if (m && m.diffuseMap) { if (m.emissiveMap !== m.diffuseMap) { m.emissiveMap = m.diffuseMap; m.update(); } } else keep.push(b); }\n      this.fresh = keep;\n    }\n    // Neon rims breathe; the ghost pulses in the piece's colour.\n    const breathe = 1.6 + 0.6 * Math.sin(this.t * 1.7);\n    for (const rim of this.rims) setGlow(rim, rim.built.obj.render.material.color, this.over ? 0.3 : breathe);\n    if (this.ghost.length && this.ghostColor) {\n      const k = 0.55 + 0.3 * Math.sin(this.t * 9);\n      const tint = mix(this.ghostColor, EMPTY, 0.35);\n      for (const [c, r] of this.ghost) paint(this.cells[r][c], tint, k);\n    }\n  },\n  on: {\n    pointerDown(me, game, p) {\n      if (game.feed.mode === \"preview\") return;\n      if (!p.world || this.over) return;\n      // In a feed a piece can wait, picked: this touch says where it goes (or drags it there).\n      if (this.drag && game.feed.mode) { this.press = { w: p.world, moved: false, picked: false }; return; }\n      if (this.drag) return;\n      for (const piece of this.tray) {\n        if (!piece || piece.dim) continue;\n        if (Math.abs(p.world[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(p.world[2] - TRAY_Z) < 1.9) {\n          this.drag = piece;\n          this.press = { w: p.world, moved: false, picked: true };\n          game.sound(\"select\", 0.45);\n          follow(this, game, p);\n          return;\n        }\n      }\n    },\n    pointerMove(me, game, p) {\n      if (game.feed.mode === \"preview\") return;\n      if (this.drag && p.world) { if (this.press) this.press.moved = true; follow(this, game, p); }\n    },\n    pointerUp(me, game, p) {\n      if (game.feed.mode === \"preview\" || !this.drag) return;\n      const press = this.press;\n      this.press = null;\n      if (game.feed.mode) {\n        // A release the feed took (a vertical swipe to the next game): the piece goes back to the tray.\n        if (p && p.cancelled) { unpick(this, game); return; }\n        if (press && !press.moved) { if (press.picked) pick(this, game, this.drag); else tapAt(this, game, press.w); return; }\n      }\n      drop(this, game);\n    },\n  },\n});\n","settings":[{"key":"lift","label":"Piece above the finger","value":1.8,"min":0,"max":4,"step":0.1,"unit":"cells"}],"createdAt":1796690903571,"updatedAt":1796690903571,"steps":["Raise an 8 by 8 board of glowing cells in a wave, fitting the camera to the screen width.","Deal three random pieces into the tray, preferring pieces that fit.","Drag a piece: it floats above the board under your finger and a pulsing ghost shows where it lands.","Drop it on free cells: the blocks fall, squash and settle; anywhere else sends it back to the tray.","Full rows and columns flash white and burst into shards with shake, bloom and colour fringes; several at once or in a row is a combo.","Pieces that no longer fit turn grey. When none fits, colour drains away, the game is over and the best score is saved."]}],"settings":{"quality":{"mode":"auto","tier":"medium"},"splash":false,"budgetMB":10,"orientation":"portrait","storePackage":false,"developer":false,"ui":{"theme":"arcade"},"feed":{"play":{"scene":"Play"},"preview":{"scene":"Play","autoplay":"none"},"score":"score","verticalInput":true,"length":"medium","moods":["brainy","chill"],"category":"quiz","palette":["#07051C","#3A1A78","#4F7CFF","#FF5FCB","#FFD60A","#FFFFFF"]}},"createdAt":1796690903571,"updatedAt":1796690903571,"example":"blockburst"};
window.__MMINER_OPTIONS__ = {"target":"swipeandplay","cssFile":true,"splash":false,"blobs":{"a_95384h5":"assets/a_95384h5.webp","a_rtehsj0":"assets/a_rtehsj0.webp"}};
window.__MMINER_SCRIPTS__ = {
"scr_iv7ukq5": function (behaviour, libs) {"use strict";
// Block Burst 3D: the whole puzzle in one behaviour, written against the engine API.
// The board lies flat (x right, z towards the player); pieces float above it while you drag.
const COLORS = ["#FF4D6D", "#FF9F1C", "#FFD60A", "#3DDC84", "#22D3EE", "#4F7CFF", "#A66CFF", "#FF5FCB"];
const EMPTY = "#1B2160";
const EMPTY_GLOW = "#3D4BC7";
const DIM = "#4A4F66";
const SHAPES = [
  [[0,0]],
  [[0,0],[1,0]], [[0,0],[0,1]],
  [[0,0],[1,0],[2,0]], [[0,0],[0,1],[0,2]],
  [[0,0],[1,0],[2,0],[3,0]], [[0,0],[0,1],[0,2],[0,3]],
  [[0,0],[1,0],[2,0],[3,0],[4,0]], [[0,0],[0,1],[0,2],[0,3],[0,4]],
  [[0,0],[1,0],[0,1],[1,1]],
  [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
  [[0,0],[0,1],[1,1]], [[1,0],[0,1],[1,1]], [[0,0],[1,0],[0,1]], [[0,0],[1,0],[1,1]],
  [[0,0],[0,1],[0,2],[1,2]], [[1,0],[1,1],[1,2],[0,2]], [[0,0],[1,0],[0,1],[0,2]], [[0,0],[1,0],[1,1],[1,2]],
  [[0,0],[1,0],[2,0],[1,1]], [[1,0],[0,1],[1,1],[2,1]], [[0,0],[0,1],[1,1],[0,2]], [[1,0],[0,1],[1,1],[1,2]],
  [[0,0],[1,0],[1,1],[2,1]], [[1,0],[2,0],[0,1],[1,1]],
  [[0,0],[0,1],[0,2],[1,2],[2,2]], [[2,0],[2,1],[0,2],[1,2],[2,2]], [[0,0],[1,0],[2,0],[0,1],[0,2]], [[0,0],[1,0],[2,0],[2,1],[2,2]],
];
const N = 8, LEFT = -3.5, FAR = -5.0;          // cell (c, r) sits at x = LEFT + c, z = FAR + r
const BLOCK = [0.9, 0.55, 0.9], BLOCK_Y = 0.35;
const TRAY_Z = 4.4, TRAY_X = [-2.9, 0, 2.9], TRAY_SCALE = 0.5, TRAY_Y = 0.45;
const HOLD_Y = 1.3;                              // how high a dragged piece floats
const VIEW_HALF_WIDTH = 5.6;                     // the camera fits this much either side of the board

// ---- small helpers ----
function rgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return "#" + x.map((v, i) => Math.round((v + (y[i] - v) * t) * 255).toString(16).padStart(2, "0")).join("");
}
function mats(a) { const r = (a.built.visual || a.built.entity).render; return r ? r.meshInstances.map((mi) => mi.material) : []; }
/** Base colour plus a glow of the same colour (bloom picks the glow up). */
function paint(a, hex, glow) {
  a.setColor(hex);
  setGlow(a, hex, glow);
}
function setGlow(a, hex, k) {
  const c = rgb(hex);
  for (const m of mats(a)) {
    m.emissive.set(c[0] * k, c[1] * k, c[2] * k);
    // The bevel texture arrives a moment after a spawn: let the glow follow it once it is there.
    if (m.diffuseMap && m.emissiveMap !== m.diffuseMap) m.emissiveMap = m.diffuseMap;
    m.update();
  }
}
function cellPos(c, r) { return [LEFT + c, BLOCK_Y, FAR + r]; }
function sizeOf(shape) { let w = 0, h = 0; for (const [x, y] of shape) { w = Math.max(w, x + 1); h = Math.max(h, y + 1); } return [w, h]; }
function fits(st, shape, c0, r0) {
  for (const [x, y] of shape) { const c = c0 + x, r = r0 + y; if (c < 0 || r < 0 || c >= N || r >= N || st.grid[r][c]) return false; }
  return true;
}
function anyFit(st, shape) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (fits(st, shape, c, r)) return true; return false; }

// ---- tray ----
function trayPoint(piece, i) {
  const [x, y] = piece.shape[i];
  return [TRAY_X[piece.slot] + (x - (piece.w - 1) / 2) * TRAY_SCALE, TRAY_Y, TRAY_Z + (y - (piece.h - 1) / 2) * TRAY_SCALE];
}
function toTray(piece, game, fresh) {
  const s = BLOCK.map((v) => v * TRAY_SCALE);
  piece.blocks.forEach((b, i) => {
    const p = trayPoint(piece, i);
    if (fresh) {
      b.setPosition(p[0], -1.2, p[2]); b.setScale(0.01, 0.01, 0.01); b.setRotation(0, 90, 0);
      game.wait(i * 0.035 + piece.slot * 0.09, () => game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.45, { ease: "back" }));
    } else game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.25, { ease: "out" });
  });
}
function dim(piece, on) {
  if (piece.dim === on) return;
  piece.dim = on;
  for (const b of piece.blocks) paint(b, on ? DIM : piece.color, on ? 0 : 0.35);
}
function deal(st, game) {
  for (let s = 0; s < 3; s++) {
    let shape = game.pick(SHAPES);
    for (let tries = 0; tries < 30 && !anyFit(st, shape); tries++) shape = game.pick(SHAPES);
    const [w, h] = sizeOf(shape);
    const color = game.pick(COLORS);
    const blocks = shape.map(() => { const b = game.spawn("Block", [0, -2, TRAY_Z]); paint(b, color, 0.35); st.fresh.push(b); return b; });
    st.tray[s] = { slot: s, shape, color, blocks, w, h, dim: false };
    toTray(st.tray[s], game, true);
  }
  game.sound("pop", 0.4);
}

// ---- ghost preview ----
function setGhost(st, piece, target) {
  const key = target ? target.join(",") : "";
  if (key === st.ghostKey) return;
  for (const [c, r] of st.ghost) paint(st.cells[r][c], EMPTY, 0.25);
  st.ghost = [];
  st.ghostKey = key;
  st.ghostColor = piece ? piece.color : null;
  if (!target) return;
  for (const [x, y] of piece.shape) { const c = target[0] + x, r = target[1] + y; st.ghost.push([c, r]); }
}

// ---- dragging ----
function follow(st, game, p) {
  const piece = st.drag;
  // The piece sits a little above the finger so it is not hidden under it.
  const ax = p.world[0], az = p.world[2] - st.lift;
  const c0 = Math.round(ax - (piece.w - 1) / 2 - LEFT);
  const r0 = Math.round(az - (piece.h - 1) / 2 - FAR);
  // Held straight above where it would land: the camera's angle shows the ghost just below it.
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.shape[i];
    b.setPosition(ax + x - (piece.w - 1) / 2, HOLD_Y, az + y - (piece.h - 1) / 2);
    b.setScale(BLOCK[0] * 1.04, BLOCK[1] * 1.04, BLOCK[2] * 1.04);
  });
  st.target = fits(st, piece.shape, c0, r0) ? [c0, r0] : null;
  setGhost(st, piece, st.target);
}

// ---- clearing lines ----
function clearLines(st, game) {
  const rows = [], cols = [];
  for (let r = 0; r < N; r++) if (st.grid[r].every(Boolean)) rows.push(r);
  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N; r++) if (!st.grid[r][c]) { full = false; break; } if (full) cols.push(c); }
  const lines = rows.length + cols.length;
  if (!lines) { st.combo = 0; game.set("combo", 0); return; }
  st.combo += 1;
  game.set("combo", st.combo);
  const doomed = new Map();
  for (const r of rows) for (let c = 0; c < N; c++) doomed.set(r * N + c, [c, r]);
  for (const c of cols) for (let r = 0; r < N; r++) doomed.set(r * N + c, [c, r]);
  let i = 0, sx = 0, sz = 0;
  for (const [c, r] of doomed.values()) {
    const cell = st.grid[r][c];
    st.grid[r][c] = null;
    const p = cellPos(c, r);
    sx += p[0]; sz += p[2];
    game.wait(0.12 + i++ * 0.022, () => {
      setGlow(cell.block, "#FFFFFF", 2.2);
      game.tween(cell.block, { position: [p[0], 1.1, p[2]], scale: [1.15, 0.8, 1.15] }, 0.1, { ease: "out", then: () => {
        game.burst([p[0], 1.1, p[2]], { color: cell.color, color2: "#FFFFFF", count: 10, speed: 5, size: 0.16, shape: "square", gravity: 12, life: 0.8 });
        game.tween(cell.block, { position: [p[0], 2.2, p[2]], scale: 0.01, rotation: [game.random(-180, 180), game.random(-180, 180), 0] }, 0.22, { ease: "in", then: () => cell.block.destroy() });
      } });
      const glowCell = st.cells[r][c];
      paint(glowCell, mix(cell.color, EMPTY, 0.3), 1.4);
      game.wait(0.35, () => paint(glowCell, EMPTY, 0.25));
    });
  }
  const n = doomed.size;
  const points = lines * 10 * st.combo + (lines > 1 ? lines * lines * 5 : 0);
  game.add("score", points);
  game.add("lines", lines);
  const center = [sx / n, 1.8, sz / n];
  game.popText("+" + points, center, { color: "#FFFFFF", size: 0.95 });
  if (st.combo > 1) game.popText("Combo x" + st.combo, [center[0], 2.9, center[2] - 0.6], { color: "#FFD60A", size: 0.8 });
  if (lines >= 2) game.popText(lines >= 4 ? "Unbelievable!" : lines === 3 ? "Amazing!" : "Great!", [0, 3.2, FAR - 1], { color: "#FF5FCB", size: 1.1, life: 1.2 });
  game.wait(0.12, () => {
    game.shake(Math.min(0.8, 0.16 + 0.12 * lines + 0.05 * st.combo), 0.25 + 0.08 * lines);
    if (game.postPulse) game.postPulse({ bloom: 0.8 + 0.5 * lines + 0.2 * st.combo, fringing: 0.25 * lines, saturation: 0.15 }, 0.45 + 0.1 * lines);
    if (lines >= 3) game.flash("#FFFFFF", 0.3);
  });
  game.sound(lines >= 2 || st.combo > 1 ? "combo" : "clear", 0.85);
  game.vibrate(lines >= 2 ? 70 : 35);
  if (st.grid.every((row) => row.every((x) => !x))) {
    game.add("score", 300);
    game.wait(0.6, () => {
      game.popText("Board clear! +300", [0, 2.6, FAR + 3.5], { color: "#3DDC84", size: 1, life: 1.4 });
      game.flash("#3DDC84", 0.5); game.shake(0.6, 0.5); game.sound("cheer", 0.7);
      if (game.postPulse) game.postPulse({ bloom: 2.5, saturation: 0.3 }, 1);
      for (let k = 0; k < 6; k++) game.wait(k * 0.08, () => game.burst([game.random(-3, 3), 1, FAR + game.random(1, 6)], { color: game.pick(COLORS), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
    });
  }
}

function checkOver(st, game) {
  const left = st.tray.filter(Boolean);
  if (!left.length) return;
  let anyMove = false;
  for (const piece of left) { const ok = anyFit(st, piece.shape); dim(piece, !ok); if (ok) anyMove = true; }
  if (anyMove) return;
  st.over = true;
  const score = Number(game.get("score") ?? 0);
  if (score > Number(game.get("bestScore") ?? 0)) { game.set("bestScore", score); game.set("newBest", true); }
  game.sound("over", 0.8);
  game.shake(0.35, 0.45);
  game.popText("No more moves", [0, 2.6, FAR + 3.5], { color: "#FF4D6D", size: 0.95, life: 1.6 });
  if (game.setPost) game.setPost({ saturation: 0.35, vignette: 0.75 });
  let k = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const cell = st.grid[r][c];
    if (cell) game.wait(k++ * 0.012, () => { paint(cell.block, DIM, 0); game.tween(cell.block, { position: [LEFT + c, BLOCK_Y - 0.15, FAR + r] }, 0.3, { ease: "out" }); });
  }
  // In a game feed the run is over here (the feed shows its own end card).
  game.wait(2.1, () => { if (game.feed.mode) game.feed.over(); else game.goToScene("Game over"); });
}

// ---- in a game feed ----
// The drag up from the tray is the feed's swipe there: a piece is tapped, then the board where it goes.
function pick(st, game, piece) {
  st.drag = piece; st.target = null;
  setGhost(st, null, null);
  const s = BLOCK.map((v) => v * TRAY_SCALE * 1.25);
  piece.blocks.forEach((b, i) => { const p = trayPoint(piece, i); b.setPosition(p[0], p[1] + 0.6, p[2]); b.setScale(s[0], s[1], s[2]); });
  game.sound("select", 0.45);
}
function unpick(st, game) {
  const piece = st.drag;
  st.drag = null; st.target = null;
  setGhost(st, null, null);
  if (piece) toTray(piece, game, false);
}
function trayPieceAt(st, w) {
  for (const piece of st.tray) if (piece && !piece.dim && Math.abs(w[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(w[2] - TRAY_Z) < 1.9) return piece;
  return null;
}
/** A tap with a piece picked: another piece in the tray swaps it; on the board it lands centred there (or one cell off). */
function tapAt(st, game, w) {
  const other = trayPieceAt(st, w);
  if (other) { const was = st.drag; unpick(st, game); if (other !== was) pick(st, game, other); else game.sound("click", 0.3); return; }
  const piece = st.drag;
  const c0 = Math.round(w[0] - (piece.w - 1) / 2 - LEFT), r0 = Math.round(w[2] - (piece.h - 1) / 2 - FAR);
  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (fits(st, piece.shape, c0 + dc, r0 + dr)) { st.target = [c0 + dc, r0 + dr]; drop(st, game); return; }
  }
  game.sound("click", 0.3);
}
/** Rows and columns that would be full with the piece at (c0, r0). */
function linesWith(st, shape, c0, r0) {
  const on = (c, r) => !!st.grid[r][c] || shape.some(([x, y]) => c0 + x === c && r0 + y === r);
  let n = 0;
  for (let r = 0; r < N; r++) { let full = true; for (let c = 0; c < N && full; c++) full = on(c, r); if (full) n++; }
  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N && full; r++) full = on(c, r); if (full) n++; }
  return n;
}
/** The feed's preview card plays itself: the placement that clears the most lines, else one that hugs walls and blocks. */
function bestMove(st) {
  let best = null;
  for (const piece of st.tray) {
    if (!piece || piece.dim) continue;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!fits(st, piece.shape, c, r)) continue;
      let touch = 0;
      for (const [x, y] of piece.shape) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + x + dx, rr = r + y + dy;
        if (cc < 0 || rr < 0 || cc >= N || rr >= N || st.grid[rr][cc]) touch++;
      }
      const score = linesWith(st, piece.shape, c, r) * 100 + touch - piece.shape.length * 0.5 + Math.random() * 0.8;
      if (!best || score > best.score) best = { piece, c, r, score };
    }
  }
  return best;
}
function demoStep(st, game, dt) {
  if (st.over) return;
  const b = st.bot;
  if (!b) {
    st.botWait -= dt;
    if (st.botWait > 0 || st.drag) return;
    const m = bestMove(st);
    if (!m) return;
    const from = [TRAY_X[m.piece.slot], 0, TRAY_Z];
    const to = [m.c + (m.piece.w - 1) / 2 + LEFT, 0, m.r + (m.piece.h - 1) / 2 + FAR + st.lift];
    st.bot = { from, to, t: 0 };
    st.drag = m.piece;
    game.sound("select", 0.45);
    follow(st, game, { world: from });
    return;
  }
  b.t = Math.min(1, b.t + dt / 0.45);
  const e = b.t * b.t * (3 - 2 * b.t);
  follow(st, game, { world: [b.from[0] + (b.to[0] - b.from[0]) * e, 0, b.from[2] + (b.to[2] - b.from[2]) * e] });
  if (b.t >= 1) { st.bot = null; drop(st, game); st.botWait = 0.35 + Math.random() * 0.35; }
}

function drop(st, game) {
  const piece = st.drag;
  st.drag = null;
  const target = st.target;
  st.target = null;
  setGhost(st, null, null);
  if (!target) { toTray(piece, game, false); game.sound("click", 0.3); return; }
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.shape[i];
    const c = target[0] + x, r = target[1] + y;
    st.grid[r][c] = { block: b, color: piece.color };
    const p = cellPos(c, r);
    // Fall onto the cell, squash, then settle.
    game.tween(b, { position: p, scale: BLOCK }, 0.13, { ease: "in", then: () => {
      b.setScale(BLOCK[0] * 1.14, BLOCK[1] * 0.62, BLOCK[2] * 1.14);
      game.tween(b, { scale: BLOCK }, 0.24, { ease: "back" });
      if (i === 0) { game.shake(0.07, 0.12); game.sound("place", 0.7); game.vibrate(12); }
      game.burst([p[0], 0.1, p[2]], { color: mix(piece.color, "#FFFFFF", 0.5), count: 4, speed: 1.6, size: 0.08, gravity: 3, life: 0.4 });
    } });
  });
  st.tray[piece.slot] = null;
  game.add("score", piece.blocks.length);
  game.wait(0.14, () => {
    clearLines(st, game);
    if (st.tray.every((t) => !t)) game.wait(0.25, () => { deal(st, game); game.wait(0.05, () => checkOver(st, game)); });
    else checkOver(st, game);
  });
}

behaviour("Block Burst", {
  settings: { lift: 1.8 },
  start(me, game) {
    // Fit the board to the screen width: narrow phones get a wider view.
    const cam = game.camera;
    this.camPos = cam ? cam.position : [0, 20, 12];
    if (cam && cam.entity.camera) {
      const target = [0, 0, -0.6];
      const d = Math.hypot(this.camPos[0] - target[0], this.camPos[1] - target[1], this.camPos[2] - target[2]);
      const aspect = Math.max(0.3, game.screen.width / Math.max(1, game.screen.height));
      // In a feed the Skip tab (52 px) lies on the right edge beside the board's lower corner: the board gets the
      // width left of it, so no cell is under the tab.
      const w = game.screen.width, beside = game.feed.mode === "play" && aspect < 0.8;
      const view = beside ? VIEW_HALF_WIDTH * 0.88 * w / (w - 64) : VIEW_HALF_WIDTH;
      if (beside) cam.setPosition(this.camPos[0] + 26 * 2 * 1.06 * view / w, this.camPos[1], this.camPos[2]);
      const half = Math.atan(view / d);
      const vfov = 2 * Math.atan(Math.tan(half) / aspect) * 180 / Math.PI;
      cam.entity.camera.fov = Math.max(34, Math.min(64, vfov));
    }
    this.grid = []; this.cells = [];
    for (let r = 0; r < N; r++) {
      this.grid.push(new Array(N).fill(null));
      this.cells.push([]);
      for (let c = 0; c < N; c++) {
        const p = cellPos(c, r);
        const cell = game.spawn("Cell", [p[0], -0.6, p[2]]);
        paint(cell, EMPTY, 0.25);
        cell.setScale(0.01, 0.01, 0.01);
        game.wait((r + c) * 0.025, () => game.tween(cell, { position: [p[0], 0, p[2]], scale: [0.94, 0.14, 0.94] }, 0.4, { ease: "back" }));
        this.cells[r].push(cell);
      }
    }
    this.rims = game.byTag("rim");
    this.tray = [null, null, null];
    this.ghost = []; this.ghostKey = ""; this.ghostColor = null; this.fresh = [];
    this.drag = null; this.target = null; this.combo = 0; this.over = false; this.t = 0;
    game.set("score", 0); game.set("combo", 0); game.set("lines", 0); game.set("newBest", false);
    game.wait(0.55, () => deal(this, game));
    this.bot = null; this.botWait = 0.4; this.press = null;
    if (game.feed.mode === "play") game.wait(1.1, () => game.popText("Tap a piece, then tap the board", [0, 1.2, 0], { color: "#FFFFFF", size: 0.44, life: 2.4 }));
  },
  update(me, game, dt) {
    this.t += dt;
    if (game.feed.mode === "preview") demoStep(this, game, dt);
    // Freshly spawned blocks: once their bevel texture is in, make the glow follow it.
    if (this.fresh.length) {
      const keep = [];
      for (const b of this.fresh) { const m = mats(b)[0]; if (b.dead) continue; if (m && m.diffuseMap) { if (m.emissiveMap !== m.diffuseMap) { m.emissiveMap = m.diffuseMap; m.update(); } } else keep.push(b); }
      this.fresh = keep;
    }
    // Neon rims breathe; the ghost pulses in the piece's colour.
    const breathe = 1.6 + 0.6 * Math.sin(this.t * 1.7);
    for (const rim of this.rims) setGlow(rim, rim.built.obj.render.material.color, this.over ? 0.3 : breathe);
    if (this.ghost.length && this.ghostColor) {
      const k = 0.55 + 0.3 * Math.sin(this.t * 9);
      const tint = mix(this.ghostColor, EMPTY, 0.35);
      for (const [c, r] of this.ghost) paint(this.cells[r][c], tint, k);
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (game.feed.mode === "preview") return;
      if (!p.world || this.over) return;
      // In a feed a piece can wait, picked: this touch says where it goes (or drags it there).
      if (this.drag && game.feed.mode) { this.press = { w: p.world, moved: false, picked: false }; return; }
      if (this.drag) return;
      for (const piece of this.tray) {
        if (!piece || piece.dim) continue;
        if (Math.abs(p.world[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(p.world[2] - TRAY_Z) < 1.9) {
          this.drag = piece;
          this.press = { w: p.world, moved: false, picked: true };
          game.sound("select", 0.45);
          follow(this, game, p);
          return;
        }
      }
    },
    pointerMove(me, game, p) {
      if (game.feed.mode === "preview") return;
      if (this.drag && p.world) { if (this.press) this.press.moved = true; follow(this, game, p); }
    },
    pointerUp(me, game, p) {
      if (game.feed.mode === "preview" || !this.drag) return;
      const press = this.press;
      this.press = null;
      if (game.feed.mode) {
        // A release the feed took (a vertical swipe to the next game): the piece goes back to the tray.
        if (p && p.cancelled) { unpick(this, game); return; }
        if (press && !press.moved) { if (press.picked) pick(this, game, this.drag); else tapAt(this, game, press.w); return; }
      }
      drop(this, game);
    },
  },
});

},
};
