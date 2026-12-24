/**
 * The JSON API between the app and the Apps Script backend (SPEC.md 3.1). Types and names only,
 * shared by both sides.
 *
 * Every call is a POST with Content-Type text/plain;charset=utf-8 (anything else triggers a CORS
 * preflight, which Apps Script does not answer) and a JSON body {token, action, payload}.
 *
 * Saving:
 *   - Send back the updated_at you read, or null for a new row. If the row has changed since,
 *     the answer is a conflict with the current version, and nothing is written.
 *   - If the Sheet already holds exactly what you sent, the answer is ok. So it is always safe to
 *     retry a save whose answer got lost.
 *   - Columns you leave out keep their value; null clears them.
 *   - The server sets created_at, updated_at and deleted.
 */
import type { DataTabName, Row, SettingKey, TabName } from './schema';

/** Tabs whose rows belong to a parent row and are saved with it as one unit. */
export const CHILD_TABS = {
  Sessions: ['StrengthSets', 'ClimbEntries', 'HangSets', 'EnduranceLegs'],
  Templates: ['TemplateItems'],
  HangWorkouts: ['HangWorkoutItems'],
} as const;

/** Child tab -> its parent tab and the column that points there. */
export const PARENT_OF = {
  StrengthSets: { tab: 'Sessions', column: 'session_id' },
  ClimbEntries: { tab: 'Sessions', column: 'session_id' },
  HangSets: { tab: 'Sessions', column: 'session_id' },
  EnduranceLegs: { tab: 'Sessions', column: 'session_id' },
  TemplateItems: { tab: 'Templates', column: 'template_id' },
  HangWorkoutItems: { tab: 'HangWorkouts', column: 'workout_id' },
  PlanItems: { tab: 'PlanSessions', column: 'plan_session_id' },
} as const;

/** Tabs the app may add to and edit through `save` and `setDeleted`. */
export const SAVE_TABS = ['Sessions', 'Checkins', 'Mindfulness', 'WeekNotes', 'Exercises', 'Locations', 'Templates', 'HangWorkouts'] as const;
export type SaveTab = (typeof SAVE_TABS)[number];
export type ChildTab = keyof typeof PARENT_OF;

export type ErrorCode =
  | 'unauthorized' // missing or wrong token
  | 'bad_request' // malformed request; a bug in the caller
  | 'invalid' // the data breaks the schema; see details
  | 'conflict' // the row changed since it was read; see current
  | 'not_found'
  | 'busy' // another save holds the lock; try again
  | 'schema_mismatch' // the Sheet's columns or version differ from this code
  | 'server_error';

export interface ApiErrorBody {
  code: ErrorCode;
  /** Plain words, fit to show Tyler. */
  message: string;
  /** For `invalid`: every problem found. */
  details?: string[];
  /** For `conflict`: what the Sheet holds now. */
  current?: SavedUnit;
}

export type AnyRow = Record<string, string | number | boolean | null>;
export type Children = Partial<Record<ChildTab, AnyRow[]>>;

export interface SavedUnit {
  row: AnyRow;
  children?: Children;
}

export interface Actions {
  /** Checks the URL and token. */
  ping: { payload: Record<string, never>; data: { sheet: string; schema_version: number; now: string } };

  /** TEST Sheet only: bring the Sheet up to this code's schema version, as the Sheet's menu does. */
  upgrade: { payload: Record<string, never>; data: { log: string[] } };

  /** What the app needs once at launch: settings and the library. */
  bootstrap: {
    payload: Record<string, never>;
    data: {
      schema_version: number;
      now: string;
      settings: Array<Row<'Settings'>>;
      tabs: {
        Exercises: Array<Row<'Exercises'>>;
        Locations: Array<Row<'Locations'>>;
        Templates: Array<Row<'Templates'>>;
        TemplateItems: Array<Row<'TemplateItems'>>;
        HangWorkouts: Array<Row<'HangWorkouts'>>;
        HangWorkoutItems: Array<Row<'HangWorkoutItems'>>;
      };
      problems: string[];
    };
  };

  /**
   * Live rows of the named tabs. With from and to (inclusive), only rows in that date range: child
   * rows follow their parent, and WeekNotes covers every week the range touches.
   * Each tab takes the server 0.1 to 0.4 s, so split big reads into parallel calls.
   */
  read: {
    payload: { tabs: DataTabName[]; from?: string; to?: string };
    data: {
      now: string;
      tabs: { [N in DataTabName]?: Array<Row<N>> };
      /** Rows the coach wrote that break the schema, in plain words. */
      problems: string[];
    };
  };

  /**
   * Add or change one row, with its child rows as one unit. Each child tab you include is replaced
   * by the list you send: missing rows are soft-deleted. A child tab you leave out is not touched.
   */
  save: { payload: { tab: SaveTab; row: AnyRow; children?: Children }; data: SavedUnit };

  /** Soft-delete or restore a row with its child rows. Refused for exercises and places still in use: archive those. */
  setDeleted: { payload: { tab: SaveTab; id: string; updated_at: string | null; deleted: boolean }; data: SavedUnit };

  /** Update the app's columns on plan rows. Save the session before you link to it. All of them succeed, or none are written. */
  setPlanStatus: { payload: { updates: PlanStatusUpdate[] }; data: { rows: Array<Row<'PlanSessions'>> } };

  saveSettings: {
    payload: { settings: Array<{ key: SettingKey; value: string; updated_at: string | null }> };
    data: { settings: Array<Row<'Settings'>> };
  };

  /** Every row of every tab except README, deleted ones too. */
  export: {
    payload: Record<string, never>;
    data: {
      schema_version: number;
      exported_at: string;
      tabs: { [N in Exclude<TabName, 'README'>]: { columns: string[]; rows: Array<Array<string | number | boolean | null>> } };
    };
  };
}

export interface PlanStatusUpdate {
  id: string;
  updated_at: string | null;
  status?: Row<'PlanSessions'>['status'];
  session_id?: string | null;
  status_note?: string | null;
}

export type ActionName = keyof Actions;
export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiErrorBody };
