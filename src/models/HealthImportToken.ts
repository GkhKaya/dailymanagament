import mongoose, { Schema, Document } from 'mongoose';

/** Personal token an iPhone Shortcut / Android automation uses to send Health data. Only its SHA-256 hash is stored. */
export interface IHealthImportToken extends Document {
  user_id: string;
  token_hash: string;
  last_used_at: Date | null;
  last_import: Record<string, unknown> | null;
  created_at: Date;
}

const HealthImportTokenSchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true, unique: true },
  token_hash: { type: String, required: true, unique: true },
  last_used_at: { type: Date, default: null },
  last_import: { type: Schema.Types.Mixed, default: null },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

export const HealthImportToken = mongoose.models.HealthImportToken || mongoose.model<IHealthImportToken>('HealthImportToken', HealthImportTokenSchema);
