// Draws the demos no picture set has, into web/public/demos/own: figures built from a small skeleton, as
// white outlines on the dark demo panel. Run: node scripts/draw-demos.mjs
// Original drawings for this app. No picture from any other set was used to make them.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '../web/public/demos/own');
const PANEL = '#16211e'; // the same as .demo in style.css, so outlines hide what is behind them
const NEAR = '#ffffff';
const FAR = '#8fa39c';
const PROP = '#74d5c0';
const ROOM = '#5f706a';

const add = ([x, y], [dx, dy]) => [x + dx, y + dy];
const polar = (deg, length) => [Math.cos((deg * Math.PI) / 180) * length, Math.sin((deg * Math.PI) / 180) * length];
const n = (v) => Math.round(v * 10) / 10;

/** The joint between two bones that have to reach from a to b. `bend` picks the side it points to. */
function joint(a, b, l1, l2, bend) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.min(Math.hypot(dx, dy), (l1 + l2) * 0.999);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * bend;
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  return [a[0] + ux * along - uy * off, a[1] + uy * along + ux * off];
}

/** One outlined shape made of thick strokes: [points, width] each. Joins disappear inside it. */
function shape(parts, color = NEAR, line = 5) {
  const path = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`).join('');
  const layer = (stroke, extra) => parts.map(([points, width]) => `<path d="${path(points)}" stroke="${stroke}" stroke-width="${n(width + extra)}"/>`).join('');
  return layer(color, line * 2) + layer(PANEL, 0);
}

const line = (points, color = PROP, width = 6, dash = '') =>
  `<path d="${points.map((p, i) => `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`).join('')}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const curve = (d, color = PROP, width = 6, dash = '') => `<path d="${d}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const disc = ([x, y], r, color = PROP, fill = PANEL) => `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" stroke="${color}" stroke-width="6" fill="${fill}"/>`;
const box = (x, y, w, h, color = PROP) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" stroke="${color}" stroke-width="6" fill="${PANEL}"/>`;
const floor = (y = 440) => line([[40, y], [472, y]], ROOM, 5);

/** A figure from the side. Hands and ankles are given; elbows and knees follow. */
function side({ s = 0.9, shoulder, hip, head = 0, hands, ankles, feet, elbow = [1, 1], knee = [-1, -1], between = '' }) {
  const L = { arm: 72 * s, fore: 68 * s, thigh: 104 * s, shin: 100 * s, foot: 40 * s };
  const W = { torso: 54 * s, neck: 22 * s, arm: 25 * s, fore: 20 * s, hand: 22 * s, thigh: 40 * s, shin: 28 * s, foot: 18 * s };
  const arm = (i, color) => {
    const e = joint(shoulder, hands[i], L.arm, L.fore, elbow[i]);
    return shape([[[shoulder, e], W.arm], [[e, hands[i]], W.fore], [[hands[i], hands[i]], W.hand]], color);
  };
  const leg = (i, color) => {
    const k = joint(hip, ankles[i], L.thigh, L.shin, knee[i]);
    return shape([[[hip, k], W.thigh], [[k, ankles[i]], W.shin], [[ankles[i], add(ankles[i], polar(feet[i], L.foot))], W.foot]], color);
  };
  const up = (Math.atan2(shoulder[1] - hip[1], shoulder[0] - hip[0]) * 180) / Math.PI;
  const neck = add(shoulder, polar(up + head, 30 * s));
  const skull = add(shoulder, polar(up + head, 58 * s));
  const body = shape([[[hip, shoulder], W.torso], [[shoulder, neck], W.neck], [[skull, skull], 54 * s]]);
  return arm(1, FAR) + leg(1, FAR) + body + leg(0, NEAR) + between + arm(0, NEAR);
}

/** A figure from the front, standing. */
function front({ s = 0.9, at, hands, elbow = [-1, 1], ankles = 34, sway = 0 }) {
  const [x, y] = at; // between the shoulders
  const sh = [[x - 44 * s, y], [x + 44 * s, y]];
  const hp = [[x - 20 * s + sway, y + 132 * s], [x + 20 * s + sway, y + 132 * s]];
  const legs = [-1, 1].map((d, i) => {
    const ankle = [x + d * ankles * s, y + 326 * s];
    const k = joint(hp[i], ankle, 104 * s, 100 * s, 0.1 * d);
    return shape([[[hp[i], k], 38 * s], [[k, ankle], 27 * s], [[ankle, add(ankle, [d * 14 * s, 10 * s])], 18 * s]]);
  });
  const arms = hands.map((h, i) => {
    const e = joint(sh[i], h, 72 * s, 68 * s, elbow[i]);
    return shape([[[sh[i], e], 25 * s], [[e, h], 20 * s], [[h, h], 22 * s]]);
  });
  const torso = shape([
    [[sh[0], sh[1]], 32 * s],
    [[add(sh[0], [8, 8]), hp[0]], 40 * s],
    [[add(sh[1], [-8, 8]), hp[1]], 40 * s],
    [[[x, y], [x + sway, y + 130 * s]], 50 * s],
    [[[x, y], [x, y - 34 * s]], 22 * s],
    [[[x, y - 60 * s], [x, y - 60 * s]], 54 * s],
  ]);
  return legs.join('') + torso + arms.join('');
}

// ---------------------------------------------------------------------------

const DEMOS = {
  'toes-to-bar': () => {
    const bar = [250, 52];
    const rig = line([[250, 52], [250, 20]], ROOM, 5) + disc(bar, 11);
    const hang = (shoulder, hip, ankle, foot, knee = -1) =>
      side({ s: 0.8, shoulder, hip, head: 0, hands: [bar, add(bar, [6, 0])], ankles: [ankle, add(ankle, [8, 2])], feet: [foot, foot], elbow: [0.05, 0.05], knee: [knee, knee], between: '' }) + rig;
    return [hang([250, 163], [250, 268], [252, 428], 60, 0.05), hang([238, 162], [262, 265], [410, 226], -60, 0.1), hang([212, 155], [306, 196], [262, 54 + 32], -112, 0.05)];
  },
  'landmine-press': () => {
    const pivot = [474, 432];
    const pose = (hand) =>
      floor() +
      line([pivot, add(hand, [(hand[0] - pivot[0]) * 0.12, (hand[1] - pivot[1]) * 0.12])], PROP, 9) +
      side({ shoulder: [196, 206], hip: [184, 322], hands: [hand, [206, 318]], ankles: [[92, 428], [292, 426]], feet: [140, 0], elbow: [1, 1], knee: [-1, -1], between: line([pivot, hand], PROP, 9) }) +
      disc(pivot, 12);
    return [pose([232, 214]), pose([306, 152])];
  },
  'couch-stretch': () => [
    floor() + line([[84, 60], [84, 440]], ROOM, 5) +
      side({ shoulder: [196, 222], hip: [188, 340], hands: [[262, 296], [276, 300]], ankles: [[112, 338], [302, 426]], feet: [-92, 0], elbow: [1, 1], knee: [-1, -1] }),
  ],
  'deep-squat-hold': () => [
    floor() + side({ shoulder: [272, 262], hip: [204, 372], head: 30, hands: [[350, 282], [358, 278]], ankles: [[262, 426], [284, 420]], feet: [2, 2], elbow: [1, 1], knee: [-1, -1] }),
  ],
  'pogo-hops': () => {
    const pose = (lift, foot, ankleLift) =>
      floor() +
      side({ shoulder: [250, 128 - lift], hip: [250, 246 - lift], hands: [[296, 214 - lift], [290, 218 - lift]], ankles: [[250, 428 - lift + ankleLift], [262, 428 - lift + ankleLift]], feet: [foot, foot], elbow: [1, 1], knee: [-1, -1] }) +
      (lift ? line([[226, 440 - 14], [226, 440 - 34]], PROP, 5) + line([[306, 440 - 14], [306, 440 - 34]], PROP, 5) : '');
    return [pose(0, 0, 0), pose(46, 66, 1)];
  },
  'no-hang-lift': () => {
    const pose = (lift) => {
      const hand = [300, 296 - lift];
      return (
        floor() +
        side({ shoulder: [262, 178 - lift], hip: [212, 284 - lift * 0.7], hands: [hand, [236, 296 - lift]], ankles: [[222, 428], [248, 424]], feet: [0, 0], elbow: [0.02, 0.4], knee: [-1, -1] }) +
        box(278, 300 - lift, 46, 16) + line([[301, 318 - lift], [301, 372 - lift]], PROP, 5) + disc([301, 402 - lift], 34) + disc([301, 402 - lift], 7)
      );
    };
    return [pose(0), pose(24)];
  },
  'finger-curl': () => {
    // A close-up from the side: palm up, the bar end-on.
    const arm = [[[[30, 300], [214, 286]], 74], [[[214, 286], [292, 284]], 60]];
    const pose = (fingers, bar) => disc(bar, 25) + shape([...arm, [[[292, 284], ...fingers], 30]]) + disc(bar, 25) + disc(bar, 6);
    return [
      pose([[350, 312], [396, 344], [424, 372]], [420, 322]),
      pose([[356, 296], [404, 286], [432, 256]], [380, 246]),
      pose([[350, 272], [372, 226], [340, 192]], [318, 230]),
    ];
  },
  'finger-extension': () => {
    const pose = (spread, thumb) => {
      const roots = [[206, 262], [238, 246], [272, 246], [304, 260]];
      const lengths = [104, 122, 118, 94];
      const angles = [-90 - spread * 1.5, -90 - spread * 0.5, -90 + spread * 0.5, -90 + spread * 1.5];
      const tips = roots.map((r, i) => add(r, polar(angles[i], lengths[i])));
      const t0 = [204, 340];
      const t1 = add(t0, polar(thumb, 104));
      const near = (tip, root) => add(tip, [(root[0] - tip[0]) * 0.2, (root[1] - tip[1]) * 0.2]);
      const loop = [near(t1, t0), ...tips.map((tip, i) => near(tip, roots[i]))];
      const hand = shape([
        [[[256, 490], [256, 360]], 66],
        [[[238, 346], [274, 346]], 82],
        [[[222, 300], [290, 300]], 58],
        ...roots.map((r, i) => [[add(r, [0, 26]), tips[i]], 25]),
        [[add(t0, [22, 14]), t1], 28],
      ]);
      const [first, ...rest] = loop;
      const band = `M${n(first[0])} ${n(first[1])}${rest.map((p) => `L${n(p[0])} ${n(p[1])}`).join('')}Z`;
      return hand + `<path d="${band}" stroke="${PROP}" stroke-width="9" fill="none"/>`;
    };
    return [pose(5, -104), pose(17, -150)];
  },
  'rice-bucket': () => {
    const grains = Array.from({ length: 34 }, (_, i) => [146 + ((i * 67) % 222), 292 + ((i * 41) % 142)]);
    const pose = (hand) =>
      `<path d="M112 210L148 456H364L400 210" stroke="${ROOM}" stroke-width="6" fill="none"/>` +
      curve('M122 276Q190 262 256 276T390 276', PROP, 5) +
      grains.map(([x, y]) => line([[x, y], [x + 7, y + 3]], PROP, 4)).join('') +
      hand;
    const wrist = [[[[256, 40], [256, 262]], 56]];
    const open = (turn) => shape([...wrist, [[[238, 296], [274, 296]], 56], ...[-34, -12, 10, 32].map((a, i) => [[[232 + i * 16, 312], add([232 + i * 16, 312], polar(90 - a + turn, 78))], 20]), [[[turn < 0 ? 284 : 228, 288], add([turn < 0 ? 284 : 228, 288], polar(turn < 0 ? 30 : 150, 60))], 21]]);
    const fist = shape([...wrist, [[[236, 306], [276, 306]], 66]]) + [0, 1, 2].map((i) => line([[238 + i * 18, 318], [238 + i * 18, 336]], NEAR, 5)).join('');
    const turn = curve('M196 128A64 20 0 0 0 316 128', PROP, 6) + line([[302, 116], [317, 128], [300, 140]], PROP, 6);
    return [pose(open(0)), pose(fist), pose(open(-1) + turn)];
  },
  'knee-to-wall': () => {
    const wall = 392;
    const pose = (hip, shoulder) =>
      floor() + line([[wall, 60], [wall, 440]], ROOM, 5) +
      side({ shoulder, hip, hands: [[wall - 14, 236], [wall - 14, 224]], ankles: [[306, 426], [118, 428]], feet: [0, 140], elbow: [1, 1], knee: [-1, -1] });
    return [pose([212, 330], [224, 212]), pose([286, 344], [300, 226])];
  },
  'open-book': () => {
    // From above: lying on one side, front of the body towards the bottom.
    const pose = (hand, elbowBend) => {
      const shoulder = [196, 236];
      const hip = [306, 240];
      const lower = shape([[[shoulder, [188, 304]], 24], [[[188, 304], [184, 366]], 20], [[[184, 370], [184, 370]], 22]], FAR);
      const legs = shape([[[hip, [300, 332]], 38], [[[300, 332], [392, 348]], 27], [[[392, 348], [398, 384]], 18]]);
      const e = joint(shoulder, hand, 66, 62, elbowBend);
      return (
        `<rect x="56" y="54" width="400" height="378" rx="18" stroke="${ROOM}" stroke-width="5" fill="none"/>` +
        lower + shape([[[shoulder, hip], 56], [[shoulder, [152, 232]], 22], [[[126, 230], [126, 230]], 52]]) + legs +
        curve('M238 350A124 124 0 0 0 238 118', PROP, 5, '4 14') +
        shape([[[shoulder, e], 24], [[e, hand], 20], [[hand, hand], 22]])
      );
    };
    return [pose([206, 362], 0.05), pose([204, 110], -0.05)];
  },
  'shoulder-dislocate': () => {
    // From the front: only the band shows whether the arms are before or behind the body.
    const at = [256, 168];
    const pose = (hands, behind) => {
      const [l, r] = hands;
      const band = curve(`M${l[0]} ${l[1]}Q256 ${l[1] + 22} ${r[0]} ${r[1]}`, PROP, 9);
      const figure = front({ s: 0.9, at, hands, elbow: [0.02, -0.02] });
      return floor(468) + (behind ? band + figure : figure + band) + disc(l, 10) + disc(r, 10);
    };
    return [pose([[146, 268], [366, 268]], false), pose([[150, 72], [362, 72]], false), pose([[146, 268], [366, 268]], true)];
  },
  'wall-slide': () => {
    const wall = [90, 170, 250, 330].map((y, r) => line([[70, y], [442, y]], ROOM, 3) + [0, 1, 2, 3].map((c) => line([[116 + c * 92 + (r % 2) * 46, y], [116 + c * 92 + (r % 2) * 46, y + 80]], ROOM, 3)).join('')).join('');
    const pose = (hands, elbow) => `<g opacity="0.55">${wall}</g>` + floor(466) + front({ s: 0.92, at: [256, 158], hands, elbow });
    return [pose([[158, 146], [354, 146]], [-1, 1]), pose([[192, 38], [320, 38]], [-1, 1])];
  },
  'hands-behind-back': () => {
    // From the side: straight arms behind the body, then lifted, with the chest up.
    const pose = (hand, shoulder, head) =>
      floor() + side({ shoulder, hip: [262, 246], head, hands: [hand, add(hand, [5, 3])], ankles: [[258, 428], [270, 426]], feet: [0, 0], elbow: [-0.06, -0.06], knee: [-0.12, -0.12] });
    return [pose([226, 250], [258, 128], 0), pose([176, 222], [264, 130], -8)];
  },
  'wrist-flexor-stretch': () => {
    // A close-up from the side: straight arm, palm away, the other hand draws the fingers back.
    const pose = (bend, helper) => {
      const wrist = [300, 262];
      const palm = add(wrist, polar(-bend, 74));
      const tips = add(palm, polar(-bend - 6, 86));
      const thumb = add(add(wrist, polar(-bend, 40)), polar(-bend + 58, 54));
      const arm = shape([[[[24, 276], wrist], 70], [[wrist, palm], 62], [[palm, tips], 44], [[add(wrist, polar(-bend, 34)), thumb], 24]]);
      if (!helper) return arm;
      // The helping hand comes from below, behind the arm, and wraps over the fingers.
      const grip = add(palm, polar(-bend - 4, 46));
      const over = add(grip, polar(180 - bend, 46));
      return shape([[[[214, 496], add(grip, [26, 74])], 52], [[add(grip, [26, 74]), add(grip, [30, 6])], 58]], FAR) + arm + shape([[[add(grip, [34, -8]), over], 26]], FAR) + shape([[[add(grip, [40, 22]), add(over, [8, 30])], 26]], FAR);
    };
    return [pose(4, false), pose(78, true)];
  },
  'wrist-extensor-stretch': () => {
    // The same arm, palm down: the other hand presses the back of the hand towards the floor.
    const pose = (bend, helper) => {
      const wrist = [296, 214];
      const palm = add(wrist, polar(bend, 74));
      const tips = add(palm, polar(bend + 8, 84));
      const thumb = add(add(wrist, polar(bend, 36)), polar(bend + 52, 52));
      const arm = shape([[[[24, 228], wrist], 70], [[wrist, palm], 62], [[palm, tips], 44], [[add(wrist, polar(bend, 30)), thumb], 24]]);
      if (!helper) return arm;
      // The helping arm passes behind the hand, and its fingers wrap over the back of it.
      const press = add(palm, [40, 10]);
      return (
        shape([[[[120, 500], [286, 420]], 52], [[[286, 420], add(press, [-8, 34])], 58]], FAR) + arm +
        shape([[[press, add(press, [-34, 18])], 26]], FAR) + shape([[[add(press, [2, 34]), add(press, [-32, 52])], 26]], FAR)
      );
    };
    return [pose(2, false), pose(80, true)];
  },
  'soleus-stretch': () => {
    // Hands on a wall, one foot back with its heel down. Then both knees bend.
    const wall = 408;
    const pose = (shoulder, hip, knee) =>
      floor() + line([[wall, 50], [wall, 440]], ROOM, 5) +
      side({ shoulder, hip, hands: [[wall - 14, 190], [wall - 14, 178]], ankles: [[176, 426], [272, 426]], feet: [0, 0], elbow: [1, 1], knee: [knee, -1] });
    return [pose([284, 146], [228, 250], -0.05), pose([288, 166], [228, 273], -1)];
  },
  'ankle-circles': () => {
    // A close-up of one foot, lifted. The dashes show the circle the toes draw.
    const ankle = [206, 296];
    const pose = (turn) => {
      const toes = add(ankle, polar(turn, 150));
      const heel = add(ankle, polar(turn + 128, 46));
      return (
        `<ellipse cx="342" cy="314" rx="52" ry="88" stroke="${PROP}" stroke-width="6" stroke-dasharray="4 15" fill="none"/>` +
        curve('M368 262L386 284L402 258', PROP, 6) +
        shape([[[[178, 30], ankle], 78], [[ankle, heel], 58], [[heel, add(ankle, polar(turn, 52))], 60], [[add(ankle, polar(turn, 44)), toes], 48]])
      );
    };
    return [pose(-24), pose(8), pose(40)];
  },
};

// ---------------------------------------------------------------------------
// The body scan, all standing. Shown slowly while the voice guides it: which part to let go of, and a few movements.
// ---------------------------------------------------------------------------

/** An arrow head at `tip`, pointing in the direction `turn`. */
const arrow = (d, tip, turn) => curve(d, PROP, 6) + line([add(tip, polar(turn + 150, 18)), tip, add(tip, polar(turn - 150, 18))], PROP, 6);

const STAND = { s: 1.06, at: [256, 118] };
/** Where the joints of the standing figure are, for the parts that light up. Mirrors front(). */
const J = (() => {
  const { s, at: [x, y] } = STAND;
  const two = (dx, dy) => [[x - dx * s, y + dy * s], [x + dx * s, y + dy * s]];
  const hands = [[x - 74, y + 142], [x + 74, y + 142]];
  const shoulders = two(44, 0);
  const elbows = hands.map((h, i) => joint(shoulders[i], h, 72 * s, 68 * s, [0.35, -0.35][i]));
  const hips = two(20, 132);
  const ankles = two(34, 326);
  const knees = ankles.map((a, i) => joint(hips[i], a, 104 * s, 100 * s, [-0.1, 0.1][i]));
  return { x, y, s, hands, shoulders, elbows, hips, ankles, knees, head: [x, y - 60 * s] };
})();
const glow = (points, width) => line(points, PROP, width);
const spot = ([x, y], rx, ry = rx) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${PROP}" stroke="none"/>`;
const both = (f) => f(0) + f(1);
const PARTS = {
  whole: null, // the whole figure, below
  face: () => spot(J.head, 19, 21),
  jaw: () => spot(add(J.head, [0, 14]), 16, 9),
  neck: () => glow([[J.x, J.y - 32], [J.x, J.y - 10]], 18),
  shoulders: () => both((i) => spot(J.shoulders[i], 21)),
  arms: () => both((i) => glow([add(J.shoulders[i], [0, 12]), J.elbows[i], J.hands[i]], 13)),
  hands: () => both((i) => spot(add(J.hands[i], [0, 4]), 15)),
  chest: () => spot([J.x, J.y + 42], 36, 24),
  back: () => glow([[J.x, J.y + 10], [J.x, J.y + 128]], 20),
  belly: () => spot([J.x, J.y + 96], 28, 26),
  hips: () => spot([J.x, J.y + 140], 40, 18),
  thighs: () => both((i) => glow([add(J.hips[i], [0, 22]), add(J.knees[i], [0, -14])], 20)),
  calves: () => both((i) => glow([add(J.knees[i], [0, 20]), add(J.ankles[i], [0, -14])], 14)),
  feet: () => both((i) => glow([J.ankles[i], add(J.ankles[i], [i ? 15 : -15, 11])], 16)),
};

/** The bust of a person, for what the head and the shoulders do. */
const bust = (lift) => shape([[[[118, 436 - lift], [394, 436 - lift]], 96], [[[256, 330], [256, 420 - lift]], 70]]);
const face = (t) =>
  `<ellipse cx="256" cy="214" rx="92" ry="112" stroke="${NEAR}" stroke-width="5" fill="${PANEL}"/>` +
  [-1, 1].map((d) => { const x = 256 + t * 52 + d * 36 * (1 - 0.25 * Math.abs(t)); return curve(`M${n(x - 15)} 200Q${n(x)} 212 ${n(x + 15)} 200`, NEAR, 5); }).join('') +
  line([[256 + t * 60, 214], [256 + t * 74, 246], [256 + t * 58, 252]], NEAR, 5) +
  curve(`M${n(236 + t * 54)} 280Q${n(256 + t * 54)} 288 ${n(276 + t * 54)} 280`, NEAR, 5);

const MOVES = {
  ...Object.fromEntries(
    Object.entries(PARTS).map(([part, light]) => [
      `body-${part}`,
      () => {
        const figure = front({ ...STAND, hands: J.hands, elbow: [0.35, -0.35] });
        // First the tension shows, then it fades. With reduced motion, the first picture stays.
        const bright = light ? figure + light() : figure.replaceAll(NEAR, PROP);
        const faint = light ? `${figure}<g opacity="0.22">${light()}</g>` : figure;
        return [bright, faint].map((body) => floor(478) + body);
      },
    ]),
  ),
  'mob-head-turn': () => {
    const pose = (t) => bust(0) + face(t) + (t ? arrow(t > 0 ? 'M300 74Q356 86 384 134' : 'M212 74Q156 86 128 134', t > 0 ? [384, 134] : [128, 134], t > 0 ? 62 : 118) : '');
    return [pose(-1), pose(0), pose(1)];
  },
  'mob-shoulder-roll': () => {
    const rings = [92, 420].map((x) => `<ellipse cx="${x}" cy="318" rx="34" ry="44" stroke="${PROP}" stroke-width="6" stroke-dasharray="4 15" fill="none"/>`).join('');
    const pose = (lift) => bust(lift) + face(0) + rings;
    return [pose(0), pose(44)];
  },
  'mob-wrist-circles': () => {
    const wrist = [256, 318];
    const pose = (turn) => {
      const palm = add(wrist, polar(-90 + turn, 74));
      const tips = add(palm, polar(-90 + turn * 1.15, 82));
      const thumb = add(add(wrist, polar(-90 + turn, 40)), polar(-90 + turn + 58, 56));
      return (
        `<ellipse cx="256" cy="176" rx="112" ry="42" stroke="${PROP}" stroke-width="6" stroke-dasharray="4 15" fill="none"/>` +
        shape([[[[256, 490], wrist], 66], [[wrist, palm], 60], [[palm, tips], 44], [[add(wrist, polar(-90 + turn, 34)), thumb], 24]]) +
        curve('M352 214L374 194L354 170', PROP, 6)
      );
    };
    return [pose(-38), pose(0), pose(38)];
  },
  'mob-hip-circles': () => {
    const pose = (sway) => {
      const { x, y, s } = J;
      const hip = [[x - 20 * s + sway, y + 132 * s], [x + 20 * s + sway, y + 132 * s]];
      return (
        floor(478) +
        front({ ...STAND, sway, hands: [[x - 46 + sway, y + 122], [x + 46 + sway, y + 122]], elbow: [1, -1] }) +
        `<ellipse cx="${x}" cy="${n(hip[0][1] + 6)}" rx="104" ry="26" stroke="${PROP}" stroke-width="6" stroke-dasharray="4 15" fill="none"/>`
      );
    };
    return [pose(-26), pose(0), pose(26)];
  },
  'mob-knee-bend': () => {
    const pose = (drop, down) =>
      floor(478) +
      side({ s: 1.05, shoulder: [252 + drop * 0.3, 130 + drop], hip: [250 - drop * 0.6, 256 + drop], hands: [[262 + drop * 0.3, 270 + drop], [256 + drop * 0.3, 272 + drop]], ankles: [[250, 466], [262, 464]], feet: [0, 0], elbow: [1, 1], knee: [-1, -1] }) +
      (down ? arrow('M380 250L380 306', [380, 306], 90) : arrow('M380 306L380 250', [380, 250], -90));
    return [pose(0, true), pose(34, false)];
  },
};

rmSync(join(out, '../../moves'), { recursive: true, force: true });
let files = 0;
for (const [folder, set] of [[out, DEMOS], [join(out, '../../moves'), MOVES]]) {
  mkdirSync(folder, { recursive: true });
  for (const [id, draw] of Object.entries(set)) {
    draw().forEach((body, i) => {
      writeFileSync(
        join(folder, `${id}-${i + 1}.svg`),
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>\n`,
      );
      files++;
    });
  }
}
console.log(`Drew ${files} frames for ${Object.keys(DEMOS).length} exercises and ${Object.keys(MOVES).length} pictures for the body scan.`);
