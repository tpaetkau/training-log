/** The columns of schema version 1, frozen. Migration tests start from them. */
export const V1_COLUMNS: Record<string, string[]> = {
  README: 'section, tab, column, type, unit, allowed_values, written_by, description'.split(', '),
  Meta: 'key, value, created_at, updated_at'.split(', '),
  Settings: 'key, value, created_at, updated_at'.split(', '),
  Exercises: 'id, name, category, equipment, measure, unilateral, bodyweight, notes, source, archived, created_at, updated_at, deleted'.split(', '),
  Locations: 'id, name, type, wall_height_m, floor_height_m, floors, notes, archived, created_at, updated_at, deleted'.split(', '),
  Templates: 'id, name, session_type, notes, archived, created_at, updated_at, deleted'.split(', '),
  TemplateItems: 'id, template_id, order, exercise_id, sets, reps, load_kg, duration_s, rest_s, notes, created_at, updated_at, deleted'.split(', '),
  PlanSessions: 'id, week_start, date, order, session_type, title, purpose, garmin_profile, vo2max_rec, target_duration_min, target_distance_km, target_vert_m, hr_ceiling_bpm, intensity, option_group, option_label, details, coach_notes, status, session_id, status_note, created_at, updated_at, deleted'.split(', '),
  PlanItems: 'id, plan_session_id, order, item_type, exercise_id, sets, reps, load_kg, rir_target, duration_s, rest_s, edge_mm, grip, grade_target, laps, text, created_at, updated_at, deleted'.split(', '),
  Sessions: 'id, date, start_time, duration_min, session_type, title, plan_session_id, location_id, rpe, feel, no_watch, distance_km, vert_m, pain, pain_area, pain_score, fuel_carbs_g, fuel_fluid_ml, fuel_notes, conditions, notes, source, created_at, updated_at, deleted'.split(', '),
  StrengthSets: 'id, session_id, exercise_id, exercise_order, set_no, set_type, reps, load_kg, rir, duration_s, distance_m, side, notes, created_at, updated_at, deleted'.split(', '),
  ClimbEntries: 'id, session_id, order, discipline, route_name, grade, grade_system, grade_index, angle, attempts, laps, result, height_m, notes, created_at, updated_at, deleted'.split(', '),
  HangSets: 'id, session_id, order, protocol, edge_mm, grip, hands, added_load_kg, hang_s, rest_s, reps, sets, rpe, notes, created_at, updated_at, deleted'.split(', '),
  EnduranceLegs: 'id, session_id, order, mode, duration_min, distance_km, vert_m, floors, steps, pack_kg, terrain, notes, created_at, updated_at, deleted'.split(', '),
  Checkins: 'id, date, sleep_quality, energy, soreness, soreness_area, stress, motivation, illness, alcohol_drinks, pain, pain_area, pain_score, notes, created_at, updated_at, deleted'.split(', '),
  WeekNotes: 'id, week_start, note, created_at, updated_at, deleted'.split(', '),
};
