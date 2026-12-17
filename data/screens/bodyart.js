// The patient picture's artwork (images/patient/): the generated bodies cut into pieces, the trolley, and
// the kit and injury pictures. Positions are pixels on the 768 x 1376 canvas the bodies were drawn on;
// frame() turns them into the figure's 220 x 250 units. Made by the scripts in the project's
// sim/patient-art/source folder (segment.py, sheets.py): rerun them and paste their meta.json here
// if the art is redrawn.
(function () {
    const BODY = {"male":{"pieces":{"torso":[188,56,392,864],"chest":[250,310,272,260],"Rarm1":[172,432,86,134],"Rarm2":[168,528,76,116],"Rarm3":[168,610,64,100],"Rarm4":[168,694,64,136],"Rleg1":[260,868,110,166],"Rleg2":[270,984,86,164],"Rleg3":[274,1106,74,158],"Rleg4":[266,1226,76,108],"Larm1":[514,432,82,134],"Larm2":[526,528,74,118],"Larm3":[538,610,62,100],"Larm4":[536,694,66,136],"Lleg1":[400,868,110,166],"Lleg2":[412,984,86,164],"Lleg3":[420,1106,76,160],"Lleg4":[426,1228,76,106],"eyesClosed":[306,128,154,68]},"joints":{"R":{"arm":[[232,355],[215,450],[205,545],[198,628],[193,712],[205,822]],"leg":[[325,770],[321,885],[318,1000],[316,1122],[315,1245],[306,1325]]},"L":{"arm":[[538,355],[555,450],[567,545],[572,628],[577,712],[560,822]],"leg":[[450,770],[454,885],[458,1000],[460,1122],[462,1245],[468,1325]]}},"head":[385,165],"neck":[385,285],"chest":[385,440],"pelvis":[385,760],"eyes":[385,162],"tones":["black","asian","east"]},"female":{"pieces":{"torso":[210,34,348,880],"chest":[260,310,252,242],"Rarm1":[192,430,76,140],"Rarm2":[182,528,74,122],"Rarm3":[176,612,64,102],"Rarm4":[166,696,60,132],"Rleg1":[260,860,110,148],"Rleg2":[270,958,92,176],"Rleg3":[272,1092,80,170],"Rleg4":[266,1222,76,112],"Larm1":[506,432,70,136],"Larm2":[518,530,68,120],"Larm3":[530,614,64,100],"Larm4":[542,694,60,134],"Lleg1":[400,860,110,150],"Lleg2":[408,958,94,178],"Lleg3":[418,1092,80,170],"Lleg4":[426,1224,78,112],"eyesClosed":[304,126,164,68]},"joints":{"R":{"arm":[[245,350],[225,448],[210,545],[200,630],[190,715],[205,822]],"leg":[[325,780],[321,878],[318,975],[314,1108],[310,1240],[300,1322]]},"L":{"arm":[[530,350],[548,448],[565,545],[572,630],[580,715],[560,822]],"leg":[[450,780],[454,878],[458,975],[462,1108],[465,1240],[472,1322]]}},"head":[385,160],"neck":[385,290],"chest":[385,430],"pelvis":[385,770],"eyes":[385,160],"tones":["black","asian","east"]},"pregnant":{"pieces":{"torso":[210,40,348,874],"chest":[260,310,252,242],"Rarm1":[194,430,74,140],"Rarm2":[182,528,74,122],"Rarm3":[174,612,66,102],"Rarm4":[166,696,62,134],"Rleg1":[260,860,110,148],"Rleg2":[268,958,94,176],"Rleg3":[272,1092,80,170],"Rleg4":[266,1222,76,112],"Larm1":[506,432,70,136],"Larm2":[518,530,70,120],"Larm3":[530,614,66,100],"Larm4":[542,696,60,132],"Lleg1":[400,860,110,150],"Lleg2":[408,958,94,178],"Lleg3":[418,1092,80,170],"Lleg4":[426,1224,78,112],"eyesClosed":[304,126,164,68]},"joints":{"R":{"arm":[[245,350],[225,448],[210,545],[200,630],[190,715],[205,822]],"leg":[[325,780],[321,878],[318,975],[314,1108],[310,1240],[300,1322]]},"L":{"arm":[[530,350],[548,448],[565,545],[572,630],[580,715],[560,822]],"leg":[[450,780],[454,878],[458,975],[462,1108],[465,1240],[472,1322]]}},"head":[385,160],"neck":[385,290],"chest":[385,430],"pelvis":[385,770],"eyes":[385,160],"tones":["black","asian","east"]},"child":{"pieces":{"torso":[198,88,370,848],"chest":[274,366,222,210],"Rarm1":[194,456,86,130],"Rarm2":[180,540,80,108],"Rarm3":[170,612,70,88],"Rarm4":[126,684,86,132],"Rleg1":[262,882,94,118],"Rleg2":[258,954,86,148],"Rleg3":[258,1062,70,126],"Rleg4":[228,1168,82,122],"Larm1":[490,458,80,132],"Larm2":[506,540,78,114],"Larm3":[528,612,68,88],"Larm4":[554,688,86,128],"Lleg1":[408,882,96,122],"Lleg2":[420,958,88,146],"Lleg3":[438,1064,70,124],"Lleg4":[454,1168,84,122],"eyesClosed":[304,186,164,68]},"joints":{"R":{"arm":[[262,400],[240,480],[222,560],[205,632],[190,705],[168,790]],"leg":[[322,830],[316,902],[310,975],[298,1082],[285,1190],[265,1270]]},"L":{"arm":[[508,400],[528,480],[545,560],[568,632],[588,705],[606,790]],"leg":[[452,830],[458,902],[465,975],[472,1082],[480,1190],[502,1270]]}},"head":[385,230],"neck":[385,330],"chest":[385,470],"pelvis":[385,800],"eyes":[385,220],"tones":["black","asian","east"]},"bmale":{"pieces":{"torso":[146,58,478,884],"chest":[222,274,328,314],"Rarm1":[116,418,116,162],"Rarm2":[108,522,102,126],"Rarm3":[94,600,90,110],"Rarm4":[86,678,82,126],"Rleg1":[214,868,162,186],"Rleg2":[236,984,120,176],"Rleg3":[242,1102,102,172],"Rleg4":[228,1228,100,106],"Larm1":[540,420,114,160],"Larm2":[560,524,100,124],"Larm3":[586,600,90,112],"Larm4":[602,678,82,126],"Lleg1":[396,870,160,188],"Lleg2":[414,984,120,178],"Lleg3":[426,1104,102,174],"Lleg4":[442,1228,98,106],"eyesClosed":[304,126,160,68]},"joints":{"R":{"arm":[[200,340],[178,440],[155,545],[140,620],[128,695],[122,800]],"leg":[[310,780],[300,890],[293,1000],[290,1120],[285,1245],[280,1325]]},"L":{"arm":[[570,340],[592,440],[615,545],[630,620],[640,695],[648,800]],"leg":[[470,780],[478,890],[485,1000],[488,1120],[492,1245],[500,1325]]}},"head":[385,170],"neck":[385,268],"chest":[385,430],"pelvis":[385,745],"eyes":[385,160],"tones":["black","asian","east"]},"bfemale":{"pieces":{"torso":[188,42,394,892],"chest":[256,296,258,258],"Rarm1":[172,430,92,148],"Rarm2":[168,528,86,136],"Rarm3":[166,614,78,112],"Rarm4":[162,690,76,138],"Rleg1":[240,868,148,186],"Rleg2":[256,984,116,172],"Rleg3":[262,1098,104,176],"Rleg4":[264,1222,86,114],"Larm1":[508,430,90,148],"Larm2":[518,528,84,136],"Larm3":[526,614,78,112],"Larm4":[532,690,76,138],"Lleg1":[388,866,144,190],"Lleg2":[398,984,116,172],"Lleg3":[404,1098,106,174],"Lleg4":[422,1224,84,112],"eyesClosed":[304,126,164,68]},"joints":{"R":{"arm":[[233,345],[213,448],[198,545],[188,630],[182,715],[198,820]],"leg":[[320,780],[315,885],[312,1000],[310,1115],[307,1240],[298,1322]]},"L":{"arm":[[537,345],[557,448],[572,545],[582,630],[588,715],[572,820]],"leg":[[455,780],[460,885],[464,1000],[466,1115],[468,1240],[474,1322]]}},"head":[385,165],"neck":[385,285],"chest":[385,425],"pelvis":[385,765],"eyes":[385,160],"tones":["black","asian","east"]}};
    const TROLLEY = [139, 13, 491, 1363];
    // Kit and injury pictures: their pixel sizes, for their shape
    const KIT = {"igel":[120,140],"cuff":[121,140],"burn":[116,140],"knife":[100,140],"drip":[101,140],"plaster":[140,46],"evisceration":[122,140],"bruise":[137,140],"binder":[140,55],"guedel":[128,140],"tourniquet":[140,44],"cprhands":[96,140],"mask":[133,140],"bvm":[140,73],"cannula":[140,90],"collar":[117,140],"swelling":[126,140],"vacsplint":[140,47],"catheter":[120,140],"chestseal":[140,139],"abrasion":[140,124],"lucas":[116,140],"dressing":[140,139],"spo2":[140,84],"drain":[119,140],"traction":[140,44],"cvc":[123,140],"tube":[112,140],"electrode":[140,140],"laceration":[124,140]};

    const BASE = 0.176;   // figure units per canvas pixel for an adult
    const num = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

    // Skin tones (Jake, 10 Dec 2026): '' is the original artwork; the others are the same bodies
    // repainted (Gemini edits of the originals, so every joint is in the same place).
    const TONES = [['', 'White'], ['black', 'Black'], ['asian', 'South Asian'], ['east', 'East Asian']];
    const toneOf = (t) => TONES.some(x => x[0] === t) ? t : '';

    // Which body, and how big: children under 12 get the child, smaller the younger they are. An adult
    // can be bariatric (build 'bariatric'); a pregnant woman keeps the pregnant body.
    function pick(sex, age, pregnant, tone, build) {
        const n = num(age), tn = toneOf(tone);
        if (n !== null && n < 12) return { body: 'child', S: BASE * (n < 1 ? 0.62 : n < 5 ? 0.72 : 0.82), tone: tn };
        const bari = build === 'bariatric' && !pregnant;
        return { body: pregnant ? 'pregnant' : sex === 'Female' ? (bari ? 'bfemale' : 'female') : (bari ? 'bmale' : 'male'), S: BASE, tone: tn };
    }

    // Canvas pixels to figure units for that body: centred on x = 95, the top of the head at y = 13.
    function frame(p) {
        p = p || pick('Male', null, false);
        const b = BODY[p.body], S = p.S;
        const ox = 95 - b.head[0] * S, oy = 13 - b.pieces.torso[1] * S;
        const at = (q) => [ox + q[0] * S, oy + q[1] * S];
        // The older drawings (cables, the mask, the ECG dots ...) were placed for the adult man: this
        // maps those places onto this body, by its neck, pelvis and shoulders.
        const M = BODY.male, mS = BASE, mo = [95 - M.head[0] * mS, 13 - M.pieces.torso[1] * mS];
        const mAt = (q) => [mo[0] + q[0] * mS, mo[1] + q[1] * mS];
        const shW = (B, f) => f(B.joints.L.arm[0])[0] - f(B.joints.R.arm[0])[0];
        const ky = (at(b.pelvis)[1] - at(b.neck)[1]) / (mAt(M.pelvis)[1] - mAt(M.neck)[1]);
        const kx = shW(b, at) / shW(M, mAt);
        const ty = at(b.neck)[1] - ky * mAt(M.neck)[1];
        const T = (q) => [95 + (q[0] - 95) * kx, ty + q[1] * ky];
        const matrix = `matrix(${kx} 0 0 ${ky} ${95 - 95 * kx} ${ty})`;
        // Kit that goes round a limb (cuff, tourniquet, splint) is sized for an average arm or leg:
        // on a bariatric body it is drawn wider by as much as that body's upper arm and thigh are
        // wider than the average body of the same sex. 1 for every other body.
        const ref = p.body === 'bmale' ? BODY.male : p.body === 'bfemale' ? BODY.female : null;
        const armK = ref ? b.pieces.Rarm1[2] / ref.pieces.Rarm1[2] : 1;
        const legK = ref ? b.pieces.Rleg1[2] / ref.pieces.Rleg1[2] : 1;
        return { body: p.body, tone: toneOf(p.tone), S, ox, oy, at, T, kx, ky, armK, legK, matrix, art: b };
    }

    // A piece of the body as an <image>, placed in figure units.
    function place(F, box) { return { x: F.ox + box[0] * F.S, y: F.oy + box[1] * F.S, width: box[2] * F.S, height: box[3] * F.S }; }
    // The original four bodies are precached with the app; the other skin tones and the bariatric bodies
    // (images/patient/tones/) are fetched when first shown, then kept by the service worker.
    const src = (F, name) => {
        const part = name === 'eyesClosed' ? 'eyes' : name;
        const tn = toneOf(F.tone);
        if (!tn && ['male', 'female', 'pregnant', 'child'].indexOf(F.body) !== -1) return `images/patient/body/${F.body}-${part}.webp`;
        return `images/patient/tones/${F.body}${tn ? '-' + tn : ''}-${part}.webp`;
    };
    const kitSrc = (name) => `images/patient/kit/${name}.webp`;
    // A kit picture's height for a given width (or width for a height)
    const kitH = (name, w) => KIT[name] ? w * KIT[name][1] / KIT[name][0] : w;

    window.BodyArt = { BODY, TROLLEY, KIT, BASE, TONES, pick, frame, place, src, kitSrc, kitH };
})();
