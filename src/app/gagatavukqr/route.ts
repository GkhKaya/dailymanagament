// Gaga Tavuk QR menüsü (müşterinin okuttuğu sayfa)
import { servePage } from '@/lib/gagatavuk/page';

export const dynamic = 'force-dynamic';
export const GET = () => servePage('index.html');
