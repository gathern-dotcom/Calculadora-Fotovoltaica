// Fechas en hora de Colombia (America/Bogota), formato YYYY-MM-DD.
// toISOString() usa UTC: después de las 7 p.m. en Colombia ya devuelve el día siguiente.
const ZONA = 'America/Bogota';

export function fechaBogota(date = new Date()) {
  // 'en-CA' formatea como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

export function hoyBogota() {
  return fechaBogota(new Date());
}

export function sumarDiasBogota(dias) {
  const [y, m, d] = hoyBogota().split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d + dias));
  return base.toISOString().slice(0, 10);
}
