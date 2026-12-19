import mongoose, { Schema, Document } from 'mongoose';

/** One weekly summary per user and week; also marks that its push notification was claimed for sending. */
export interface IWeeklySummary extends Document {
  user_id: string;
  week_start: string; // Monday, YYYY-MM-DD
  data: Record<string, unknown>;
  sent_at: Date | null;
  created_at: Date;
}

const WeeklySummarySchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true },
  week_start: { type: String, required: true },
  data: { type: Schema.Types.Mixed, required: true },
  sent_at: { type: Date, default: null },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

WeeklySummarySchema.index({ user_id: 1, week_start: 1 }, { unique: true });

export const WeeklySummary = mongoose.models.WeeklySummary || mongoose.model<IWeeklySummary>('WeeklySummary', WeeklySummarySchema);
