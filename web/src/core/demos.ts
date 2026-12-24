/**
 * Which picture shows which exercise. Files are web/public/demos/<set>/<name>-<pose>. Built by
 * scripts/build-demos.mjs (repdb, guide) and scripts/draw-demos.mjs (own).
 */
type SetName = 'repdb' | 'guide' | 'own';

/** Exercises per set, by number of poses. Names are the ids without "ex-". */
const SETS: Record<SetName, Partial<Record<1 | 2 | 3, string>>> = {
  repdb: {
    1: 'plank side-plank copenhagen-plank front-lever suitcase-carry dead-hang frog-stretch lock-off calf-stretch hamstring-stretch hollow-hold pigeon neck-side-stretch puppy-pose knee-to-chest supine-twist cobra triceps-stretch lizard-stretch figure-four side-lunge-stretch shin-stretch',
    2: 'front-squat goblet-squat romanian-deadlift bulgarian-split-squat reverse-lunge hip-thrust leg-press single-leg-calf-raise seated-calf-raise box-jump pull-up barbell-row lat-pulldown face-pull push-up bench-press dead-bug bird-dog hanging-knee-raise back-extension wrist-roller worlds-greatest-stretch back-squat step-up lateral-lunge nordic-curl tibialis-raise chin-up scap-pull-up inverted-row one-arm-db-row overhead-press db-shoulder-press dip turkish-get-up ab-wheel pinch-block wrist-curl reverse-wrist-curl hip-90-90 thread-the-needle side-bend leg-swings side-leg-swings downward-dog-pedal',
  },
  guide: {
    2: 'deadlift trap-bar-deadlift pallof-press farmer-carry cross-body-shoulder-stretch doorway-chest-stretch childs-pose hip-flexor-stretch butterfly-stretch seated-forward-fold inchworm quad-stretch',
    3: 'single-leg-rdl eccentric-step-down hanging-leg-raise cat-cow arm-circles',
  },
  own: {
    1: 'couch-stretch deep-squat-hold',
    2: 'finger-extension knee-to-wall landmine-press no-hang-lift open-book pogo-hops wall-slide hands-behind-back soleus-stretch wrist-flexor-stretch wrist-extensor-stretch',
    3: 'ankle-circles finger-curl rice-bucket shoulder-dislocate toes-to-bar',
  },
};

/** Where the picture differs from the exercise. */
const CAPTIONS: Record<string, string> = {
  'tibialis-raise': 'Shown seated with a kettlebell',
  'pinch-block': 'Shown with a weight plate',
  'thread-the-needle': 'Go on until your shoulder and head rest on the floor',
  'turkish-get-up': 'Two of its many positions. Watch the video.',
};

export interface Demo {
  /** Line drawings are white, so they need a dark panel in light mode too. */
  drawn: boolean;
  files: string[];
  caption: string | null;
}

export const DEMOS: ReadonlyMap<string, Demo> = new Map(
  (Object.keys(SETS) as SetName[]).flatMap((set) =>
    Object.entries(SETS[set]).flatMap(([poses, names]) =>
      names!.split(' ').map((name): [string, Demo] => [
        `ex-${name}`,
        {
          drawn: set !== 'repdb',
          files: Array.from({ length: Number(poses) }, (_, i) => `demos/${set}/${name}-${i + 1}.${set === 'own' ? 'svg' : 'webp'}`),
          caption: CAPTIONS[name] ?? null,
        },
      ]),
    ),
  ),
);

/** The order poses are shown in: there and back, so the movement loops smoothly. */
export const loopOf = (poses: number): number[] => (poses === 3 ? [0, 1, 2, 1] : Array.from({ length: poses }, (_, i) => i));

/** How long each pose stays, in ms. */
export const beatOf = (poses: number): number => (poses === 3 ? 600 : 1000);
