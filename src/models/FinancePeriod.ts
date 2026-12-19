import mongoose, { Schema, Document } from 'mongoose';

/**
 * An archived finance page. Transactions are not moved: the page is the date window
 * [started_at, ended_at) plus the account balances it closed with.
 */
export interface IFinancePeriod extends Document {
  user_id: string;
  name: string;
  started_at: Date | null; // null: everything before ended_at (the first page)
  ended_at: Date;
  closing_accounts: {
    account_id: string;
    name: string;
    type: string;
    balance: number;
    current_debt: number | null;
  }[];
  total_income: number;
  total_expense: number;
  transaction_count: number;
  created_at: Date;
}

const FinancePeriodSchema: Schema = new Schema({
  user_id: { type: String, ref: 'User', required: true },
  name: { type: String, required: true },
  started_at: { type: Date, default: null },
  ended_at: { type: Date, required: true },
  closing_accounts: [{
    _id: false,
    account_id: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true },
    balance: { type: Number, required: true },
    current_debt: { type: Number, default: null },
  }],
  total_income: { type: Number, default: 0 },
  total_expense: { type: Number, default: 0 },
  transaction_count: { type: Number, default: 0 },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

FinancePeriodSchema.index({ user_id: 1, ended_at: -1 });

export const FinancePeriod = mongoose.models.FinancePeriod || mongoose.model<IFinancePeriod>('FinancePeriod', FinancePeriodSchema);
