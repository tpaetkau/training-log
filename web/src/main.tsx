import { render } from 'preact';
import './style.css';
import { prefs } from './core/prefs';
import { connection, route, start, updateReady } from './state';
import { CheckinScreen } from './screens/checkin';
import { GymScreen } from './screens/gym';
import { HangEdit, HangList, HangPlanPreview, HangPreview, HangRunScreen } from './screens/hang';
import { History } from './screens/history';
import { ExerciseScreen, PlaceScreen, WorkoutScreen } from './screens/library-edit';
import { Library } from './screens/library';
import { ListenScreen, MindLogScreen, MindScreen, ProgramScreen } from './screens/mind';
import { NewSession } from './screens/new';
import { PlanScreen } from './screens/plan';
import { SessionScreen } from './screens/session';
import { Settings } from './screens/settings';
import { Setup } from './screens/setup';
import { StretchPlanScreen, StretchRunScreen, StretchScreen } from './screens/stretch';
import { Today } from './screens/today';
import { Week } from './screens/week';
import { ToastBar } from './ui/shell';

function Screen() {
  const [name, id, part] = route.value.split('/');
  if (!connection.value || name === 'setup') return <Setup />;
  if (name === 'session' && id) return <SessionScreen key={id} id={id} />;
  if (name === 'hang') return id ? <HangPreview key={id} id={id} /> : <HangList />;
  if (name === 'hang-plan' && id) return <HangPlanPreview key={id} id={id} />;
  if (name === 'hang-edit' && id) return <HangEdit key={id} id={id} />;
  if (name === 'hang-run' && id) return <HangRunScreen key={id} id={id} />;
  if (name === 'mind') return id ? <ProgramScreen key={id} id={id} /> : <MindScreen />;
  if (name === 'listen' && id) return <ListenScreen key={id} id={id} />;
  if (name === 'mind-log' && id) return <MindLogScreen key={id} id={id} />;
  if (name === 'stretch') return id ? <StretchPlanScreen key={route.value} id={id} part={part ?? 'all'} /> : <StretchScreen />;
  if (name === 'stretch-run' && id) return <StretchRunScreen key={id} id={id} />;
  if (name === 'gym' && id) return <GymScreen key={id} id={id} />;
  if (name === 'checkin' && id) return <CheckinScreen key={id} date={id} />;
  if (name === 'plan' && id) return <PlanScreen id={id} />;
  if (name === 'library') return <Library />;
  if (name === 'exercise' && id) return <ExerciseScreen key={id} id={id} />;
  if (name === 'place' && id) return <PlaceScreen key={id} id={id} />;
  if (name === 'workout' && id) return <WorkoutScreen key={id} id={id} />;
  if (name === 'week') return <Week />;
  if (name === 'new') return <NewSession key={route.value} date={id} />;
  if (name === 'history') return <History />;
  if (name === 'settings') return <Settings />;
  return <Today />;
}

start();
render(
  <>
    <Screen />
    <ToastBar />
  </>,
  document.getElementById('app')!,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  // The first worker takes over a page that already runs the newest code. Later ones bring an update.
  let hadWorker = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (hadWorker) updateReady.value = true;
    hadWorker = true;
  });
  sw.register('./sw.js')
    .then((reg) => {
      // Fetch the exercise pictures quietly, once the app has settled.
      setTimeout(() => prefs.value.demos && navigator.onLine && (sw.controller ?? (reg as ServiceWorkerRegistration | undefined)?.active)?.postMessage('fetch-demos'), 8000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg?.update().catch(() => {}));
    })
    .catch(() => {}); // no worker here: everything works, except opening without signal
}
