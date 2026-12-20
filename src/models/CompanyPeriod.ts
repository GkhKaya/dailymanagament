import mongoose, { Schema, type Document } from 'mongoose';

/**
 * An archived company page: the whole days [start_day, end_day) in Türkiye time. Transactions are not moved.
 * opening_balances are the balances each account starts the next page with (carried over or 0).
 */
export interface ICompanyPeriod extends Document {
  company_id: mongoose.Types.ObjectId;
  name: string;
  next_name: string | null;
  start_day: string | null; // null: everything before end_day (the first page)
  end_day: string; // first day of the next page
  closing_accounts: { account_id: string; name: string; balance: number }[];
  opening_balances: { account_id: string; balance: number }[];
  reset_account_ids: string[];
  total_income: number;
  total_expense: number;
  transaction_count: number;
  created_by: string;
  created_at: Date;
}

const CompanyPeriodSchema = new Schema<ICompanyPeriod>({
  company_id: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  next_name: { type: String, default: null },
  start_day: { type: String, default: null },
  end_day: { type: String, required: true },
  closing_accounts: [{ _id: false, account_id: { type: String, required: true }, name: { type: String, required: true }, balance: { type: Number, required: true } }],
  opening_balances: [{ _id: false, account_id: { type: String, required: true }, balance: { type: Number, required: true } }],
  reset_account_ids: { type: [String], default: [] },
  total_income: { type: Number, default: 0 },
  total_expense: { type: Number, default: 0 },
  transaction_count: { type: Number, default: 0 },
  created_by: { type: String, required: true },
}, { timestamps: { createdAt: 'created_at', updatedAt: false } });

CompanyPeriodSchema.index({ company_id: 1, end_day: -1 });
export const CompanyPeriod = mongoose.models.CompanyPeriod || mongoose.model<ICompanyPeriod>('CompanyPeriod', CompanyPeriodSchema);
