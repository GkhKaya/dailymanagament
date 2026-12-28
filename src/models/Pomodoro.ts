import mongoose, { Schema, Document } from 'mongoose';

/** One finished work session ("pomo"). client_id makes a retried save land once. */
export interface IPomodoroSession extends Document {
  user_id: string;
  client_id: string;
  date: string; // YYYY-MM-DD, the user's local day it ended on
  started_at: Date;
  ended_at: Date;
  minutes: number;
  label?: string | null;
}

const PomodoroSessionSchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true },
  client_id: { type: String, required: true, maxlength: 64 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  started_at: { type: Date, required: true },
  ended_at: { type: Date, required: true },
  minutes: { type: Number, required: true, min: 1, max: 600 },
  label: { type: String, default: null, maxlength: 80 },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

PomodoroSessionSchema.index({ user_id: 1, client_id: 1 }, { unique: true });
PomodoroSessionSchema.index({ user_id: 1, date: -1 });

/** Timer lengths and goal, one row per user. */
export interface IPomodoroSettings extends Document {
  user_id: string;
  work_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  long_break_every: number;
  daily_goal: number;
  auto_start_breaks: boolean;
  auto_start_work: boolean;
  enabled: boolean;
  /** When the running phase ends, so a push can tell a locked phone; cleared once sent. */
  alarm_at?: Date | null;
  alarm_phase?: 'work' | 'short' | 'long' | null;
}

const PomodoroSettingsSchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true, unique: true },
  work_minutes: { type: Number, default: 25 },
  short_break_minutes: { type: Number, default: 5 },
  long_break_minutes: { type: Number, default: 15 },
  long_break_every: { type: Number, default: 4 },
  daily_goal: { type: Number, default: 8 },
  auto_start_breaks: { type: Boolean, default: true },
  auto_start_work: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  alarm_at: { type: Date, default: null },
  alarm_phase: { type: String, enum: ['work', 'short', 'long', null], default: null },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

PomodoroSettingsSchema.index({ alarm_at: 1 }, { sparse: true });

export const PomodoroSession = mongoose.models.PomodoroSession || mongoose.model<IPomodoroSession>('PomodoroSession', PomodoroSessionSchema);
export const PomodoroSettingsModel = mongoose.models.PomodoroSettings || mongoose.model<IPomodoroSettings>('PomodoroSettings', PomodoroSettingsSchema);
