import type { SESSION_TYPES } from '../../shared/schema';

export type SessionType = (typeof SESSION_TYPES)[number];

export const TYPE_LABEL: Record<SessionType, string> = {
  run: 'Run',
  trail_run: 'Trail run',
  strength: 'Strength',
  climb_indoor: 'Climbing, indoor',
  climb_outdoor: 'Climbing, outdoor',
  hangboard: 'Hangboard',
  stairs: 'Stairs',
  hike: 'Hike',
  alpine: 'Alpine',
  bike: 'Bike',
  run_bike: 'Run and bike',
  mobility: 'Mobility',
  ski: 'Ski',
  other: 'Other',
};

/** Column names as Tyler reads them, for the conflict screen. */
export const FIELD_LABEL: Record<string, string> = {
  date: 'Date',
  start_time: 'Start time',
  duration_min: 'Duration (min)',
  session_type: 'Type',
  title: 'Title',
  location_id: 'Place',
  rpe: 'Effort',
  feel: 'Feel',
  no_watch: 'No watch',
  distance_km: 'Distance (km)',
  vert_m: 'Vert (m)',
  pain: 'Pain',
  pain_area: 'Pain area',
  pain_score: 'Pain score',
  notes: 'Notes',
  fuel_carbs_g: 'Carbs (g)',
  fuel_fluid_ml: 'Fluid (ml)',
  fuel_notes: 'Fuel notes',
  conditions: 'Conditions',
  sleep_quality: 'Sleep',
  energy: 'Energy',
  soreness: 'Soreness',
  soreness_area: 'Sore where',
  stress: 'Life stress',
  motivation: 'Motivation',
  illness: 'Ill',
  alcohol_drinks: 'Drinks',
  note: 'Note',
  status: 'Status',
  status_note: 'Status note',
};
