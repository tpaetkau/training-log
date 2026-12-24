// Shrinks the demo pictures from two free sets into web/public/demos. Run it only to add or change one:
//   node scripts/build-demos.mjs <folder of exercise-dataset> <folder of workout-guide>
// Sources, at the commits used:
//   https://github.com/sergei-argutin/exercise-dataset 240f802 (RepDB free set, images/flat)
//   https://github.com/bryllim/workout-guide aac5992 (CC BY-SA 4.0, packages/workout-guide/assets)
// The RepDB licence forbids feeding its pictures to an image generator, and its premium-samples folder.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const [repdb, guide] = process.argv.slice(2);
if (!repdb || !guide) throw new Error('Usage: node scripts/build-demos.mjs <exercise-dataset> <workout-guide>');
const out = join(dirname(fileURLToPath(import.meta.url)), '../web/public/demos');

/** Ours -> theirs. A name on its own is the same in both. */
const REPDB = `front-squat goblet-squat romanian-deadlift bulgarian-split-squat reverse-lunge hip-thrust leg-press
single-leg-calf-raise seated-calf-raise box-jump pull-up barbell-row lat-pulldown face-pull push-up bench-press plank
side-plank copenhagen-plank dead-bug bird-dog hanging-knee-raise front-lever back-extension suitcase-carry dead-hang
wrist-roller frog-stretch worlds-greatest-stretch back-squat:squat step-up:step-ups lateral-lunge:side-lunge
nordic-curl:nordic-hamstring-curl tibialis-raise:kettlebell-tibialis-raise chin-up:chin-ups lock-off:flexed-arm-hang
scap-pull-up:scapular-pull-ups inverted-row:rings-inverted-row one-arm-db-row:single-arm-db-row
calf-stretch:standing-calf-stretch hamstring-stretch:wall-hamstring-stretch overhead-press:ohp
db-shoulder-press:dumbbell-shoulder-press dip:dips turkish-get-up:kettlebell-turkish-get-ups
hollow-hold:hollow-body-hold ab-wheel:ab-wheel-rollout pinch-block:plate-pinch wrist-curl:dumbbell-wrist-curl
reverse-wrist-curl:db-reverse-wrist-curl pigeon:pigeon-stretch hip-90-90:90-90-switch
neck-side-stretch puppy-pose thread-the-needle:thread-the-needle-flow knee-to-chest:knee-to-chest-stretch
supine-twist:supine-spinal-twist cobra:cobra-stretch side-bend:standing-side-bend-flow
triceps-stretch:overhead-triceps-stretch lizard-stretch figure-four:bench-figure-4-glute-stretch
side-lunge-stretch:standing-adductor-stretch leg-swings:leg-swing-front-to-back side-leg-swings:lateral-leg-swing
downward-dog-pedal shin-stretch:hero-pose`;
/**
 * Ours:theirs:frames, in the order shown. Frames that are much fainter or bolder than their neighbours are left
 * out: they flicker. Stretches run from the start position into the stretch.
 */
const GUIDE = `deadlift:deadlift:13 trap-bar-deadlift:trap-bar-deadlift:13 single-leg-rdl:single-leg-romanian-deadlift:123
eccentric-step-down:step-down:123 hanging-leg-raise:hanging-leg-raise:123 pallof-press:pallof-press:13
farmer-carry:farmer-carry:13 cat-cow:cat-cow-stretch:123 cross-body-shoulder-stretch:cross-body-shoulder-stretch:31
arm-circles:arm-circles:213 doorway-chest-stretch:doorway-chest-stretch:31 childs-pose:childs-pose:31
hip-flexor-stretch:kneeling-hip-flexor-stretch:13 butterfly-stretch:butterfly-stretch:12
seated-forward-fold:seated-forward-fold-stretch:32 inchworm:inchworm:23 quad-stretch:standing-quad-stretch:31`;

const frames = {};
let bytes = 0;
async function shrink(from, set, name, quality) {
  const { size } = await sharp(from, { density: 144 })
    .resize(384, 384, { fit: 'inside', withoutEnlargement: false })
    .webp({ quality, effort: 6 })
    .toFile(join(out, set, name));
  bytes += size;
}

for (const set of ['repdb', 'guide']) {
  rmSync(join(out, set), { recursive: true, force: true });
  mkdirSync(join(out, set), { recursive: true });
}
for (const pair of REPDB.split(/\s+/)) {
  const [ours, theirs = ours] = pair.split(':');
  const flat = (pose) => join(repdb, 'images/flat', `${theirs}-${pose}.webp`);
  const poses = existsSync(flat('start')) ? ['start', 'peak'] : ['main'];
  for (const [i, pose] of poses.entries()) await shrink(flat(pose), 'repdb', `${ours}-${i + 1}.webp`, 62);
  frames[ours] = ['repdb', poses.length];
}
for (const line of GUIDE.split(/\s+/)) {
  const [ours, theirs, which] = line.split(':');
  for (const [i, n] of [...which].entries()) await shrink(join(guide, 'packages/workout-guide/assets', theirs, `frame-${n}.svg`), 'guide', `${ours}-${i + 1}.webp`, 70);
  frames[ours] = ['guide', which.length];
}

writeFileSync(
  join(out, 'repdb/LICENCE.txt'),
  `Exercise data by RepDB (https://repdb.co). Pictures from the RepDB free set, resized for this app.
Licence: https://github.com/sergei-argutin/exercise-dataset/blob/main/LICENSE-DATA.md
They may be used inside applications with this credit. They may not be republished as a dataset, and may not
be used as input or reference for image generators.
`,
);
writeFileSync(
  join(out, 'guide/LICENCE.txt'),
  `Drawings by Bryl Lim and Everkinetic, from https://github.com/bryllim/workout-guide, licensed CC BY-SA 4.0
(https://creativecommons.org/licenses/by-sa/4.0/). Changes: resized, converted to WebP, some frames left out.
These versions are under the same licence.
`,
);
console.log(JSON.stringify(frames));
console.log(`${Object.keys(frames).length} exercises, ${Math.round(bytes / 1024)} KB`);
