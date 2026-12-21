// Gaga Tavuk sayfaları public/gaga içindeki düz HTML dosyalarıdır; burada kendi adreslerinden sunulur.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export async function servePage(file: 'index.html' | 'admin.html') {
  const html = await readFile(path.join(process.cwd(), 'public/gaga', file), 'utf8');
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
