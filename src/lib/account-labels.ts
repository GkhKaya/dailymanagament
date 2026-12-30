/** Human-readable label for an account type stored as an enum value (bank_account, credit_card, ...). */
export function accountTypeLabel(type: string | undefined, isEn: boolean): string {
  switch (type) {
    case 'cash': return isEn ? 'Cash' : 'Nakit';
    case 'debit_card': return isEn ? 'Debit card' : 'Banka kartı';
    case 'bank_account':
    case 'bank': return isEn ? 'Bank account' : 'Banka hesabı';
    case 'credit_card':
    case 'credit': return isEn ? 'Credit card' : 'Kredi kartı';
    case 'gold': return isEn ? 'Gold' : 'Altın';
    default: return type || '';
  }
}
