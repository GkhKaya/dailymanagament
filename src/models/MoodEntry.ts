import mongoose, { Schema, Document } from 'mongoose';

/** One mood check-in per user per day (1 = very bad … 5 = great), with an optional short note. */
export interface IMoodEntry extends Document {
  user_id: string;
  date: string; // YYYY-MM-DD in the user's local day
  mood: number;
  note?: string | null;
  created_at: Date;
  updated_at: Date;
}

const MoodEntrySchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  mood: { type: Number, required: true, min: 1, max: 5 },
  note: { type: String, default: null, maxlength: 280 },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

MoodEntrySchema.index({ user_id: 1, date: -1 }, { unique: true });

export const MoodEntry = mongoose.models.MoodEntry || mongoose.model<IMoodEntry>('MoodEntry', MoodEntrySchema);
