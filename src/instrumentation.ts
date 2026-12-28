export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { paylasimZamanlayiciBaslat } = await import('./lib/paylasim/zamanlayici');
    paylasimZamanlayiciBaslat();
  }
}
