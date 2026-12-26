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
  next_name: string | null; // name of the page that was opened when this one was archived
  reset_account_ids: string[]; // accounts whose balance was set to 0 at the switch (others carried over)
  stopped_subscription_ids: string[];
  stopped_installment_ids: string[];
  // true: the page opened after this one still waits for the user to set its balances (accounts were reset).
  // Missing on pages archived before this field existed.
  setup_pending?: boolean;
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
  next_name: { type: String, default: null },
  reset_account_ids: { type: [String], default: [] },
  stopped_subscription_ids: { type: [String], default: [] },
  stopped_installment_ids: { type: [String], default: [] },
  setup_pending: { type: Boolean },
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false }
});

FinancePeriodSchema.index({ user_id: 1, ended_at: -1 });

export const FinancePeriod = mongoose.models.FinancePeriod || mongoose.model<IFinancePeriod>('FinancePeriod', FinancePeriodSchema);
