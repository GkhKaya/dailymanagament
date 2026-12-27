import mongoose, { Schema, Document } from 'mongoose';

/**
 * An archived health page: the whole days [start_day, end_day) in Türkiye time. Daily logs and weigh-ins are
 * not moved; the page is that window plus what was reset when it closed, kept so it can be restored.
 */
export interface IHealthPeriod extends Document {
  user_id: string;
  name: string;
  next_name: string | null; // the page opened when this one closed
  start_day: string | null; // null: everything before end_day (the first page)
  end_day: string; // first day of the next page
  stats: Record<string, unknown>;
  goals_snapshot: { current_weight_kg: number | null; target_weight_kg: number | null; target_weight_date: Date | null; daily_calorie_goal: number | null };
  workout_snapshot: unknown[]; // WorkoutRoutine.days at closing
  saved_foods_snapshot: Record<string, unknown>[];
  choices: { goals: 'keep' | 'reset'; calorie_goal: 'keep' | 'reset'; workout: 'keep' | 'progress' | 'clear'; saved_foods: 'keep' | 'clear' };
  // true: the page opened after this one still waits for the user to enter goals again (they were reset).
  // Missing on pages archived before this field existed.
  setup_pending?: boolean;
  created_at: Date;
}

const HealthPeriodSchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true },
  name: { type: String, required: true },
  next_name: { type: String, default: null },
  start_day: { type: String, default: null },
  end_day: { type: String, required: true },
  stats: { type: Schema.Types.Mixed, default: {} },
  goals_snapshot: {
    current_weight_kg: { type: Number, default: null },
    target_weight_kg: { type: Number, default: null },
    target_weight_date: { type: Date, default: null },
    daily_calorie_goal: { type: Number, default: null },
  },
  workout_snapshot: { type: [Schema.Types.Mixed], default: [] },
  saved_foods_snapshot: { type: [Schema.Types.Mixed], default: [] },
  choices: {
    goals: { type: String, default: 'keep' },
    calorie_goal: { type: String, default: 'keep' },
    workout: { type: String, default: 'keep' },
    saved_foods: { type: String, default: 'keep' },
  },
  setup_pending: { type: Boolean },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

HealthPeriodSchema.index({ user_id: 1, end_day: -1 });

export const HealthPeriod = mongoose.models.HealthPeriod || mongoose.model<IHealthPeriod>('HealthPeriod', HealthPeriodSchema);
