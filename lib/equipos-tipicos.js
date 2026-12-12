// =========================================================================
// Equipos típicos con consumo promedio de referencia
// Para cuando el cliente no conoce la potencia de sus equipos. Son valores
// aproximados de equipos comunes en vivienda rural y fincas de Colombia:
// el asesor ajusta cantidad y horas con el cliente, y la potencia real se
// confirma con la placa del equipo en la visita técnica.
//   w        potencia típica (W)
//   h        horas de uso al día
//   noche    de esas horas, cuántas son de noche
//   dias     días de uso al mes
//   sim      ¿puede estar prendido junto con los demás?
//   motor    ¿tiene motor o compresor?
//   nota     ayuda corta para el asesor
// =========================================================================

export const EQUIPOS_TIPICOS = [
  {
    grupo: 'Iluminación y electrónica',
    equipos: [
      { nombre: 'Bombillo LED', w: 9, h: 5, noche: 4, dias: 30, sim: 'Sí', motor: 'No', nota: 'Pregunte cuántos bombillos hay en total.' },
      { nombre: 'Televisor LED (32"–43")', w: 80, h: 5, noche: 3, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Televisor LED (50"–65")', w: 150, h: 5, noche: 3, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Cargador de celular', w: 10, h: 3, noche: 2, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Router / módem de internet', w: 12, h: 24, noche: 12, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Computador portátil', w: 65, h: 4, noche: 2, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Computador de escritorio', w: 200, h: 4, noche: 1, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Equipo de sonido', w: 50, h: 3, noche: 1, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Cámaras de seguridad (kit de 4)', w: 30, h: 24, noche: 12, dias: 30, sim: 'Sí', motor: 'No' },
      { nombre: 'Cerca eléctrica', w: 10, h: 24, noche: 12, dias: 30, sim: 'Sí', motor: 'No' }
    ]
  },
  {
    grupo: 'Cocina',
    equipos: [
      { nombre: 'Nevera / refrigerador', w: 150, h: 10, noche: 5, dias: 30, sim: 'Sí', motor: 'Sí', nota: 'Horas en que trabaja el compresor, no 24 h.' },
      { nombre: 'Nevera grande (dos puertas)', w: 250, h: 10, noche: 5, dias: 30, sim: 'Sí', motor: 'Sí', nota: 'Horas en que trabaja el compresor, no 24 h.' },
      { nombre: 'Congelador horizontal', w: 200, h: 12, noche: 6, dias: 30, sim: 'Sí', motor: 'Sí' },
      { nombre: 'Licuadora', w: 400, h: 0.2, noche: 0, dias: 30, sim: 'No', motor: 'Sí' },
      { nombre: 'Microondas', w: 1100, h: 0.2, noche: 0, dias: 30, sim: 'No', motor: 'No' },
      { nombre: 'Olla arrocera', w: 700, h: 0.5, noche: 0, dias: 30, sim: 'No', motor: 'No' },
      { nombre: 'Cafetera eléctrica', w: 800, h: 0.3, noche: 0, dias: 30, sim: 'No', motor: 'No' },
      { nombre: 'Estufa eléctrica (una hornilla)', w: 1500, h: 1, noche: 0, dias: 30, sim: 'No', motor: 'No', nota: 'Consumo alto: confirme si de verdad cocina con electricidad.' }
    ]
  },
  {
    grupo: 'Lavado y aseo',
    equipos: [
      { nombre: 'Lavadora', w: 500, h: 1, noche: 0, dias: 12, sim: 'No', motor: 'Sí' },
      { nombre: 'Plancha', w: 1000, h: 0.5, noche: 0, dias: 8, sim: 'No', motor: 'No' },
      { nombre: 'Secador de pelo', w: 1200, h: 0.2, noche: 0, dias: 20, sim: 'No', motor: 'Sí' },
      { nombre: 'Ducha eléctrica', w: 3500, h: 0.3, noche: 0, dias: 30, sim: 'No', motor: 'No', nota: 'Muy alta potencia: obliga a un inversor grande. Converse con el cliente si se puede reemplazar por calentador a gas.' }
    ]
  },
  {
    grupo: 'Climatización',
    equipos: [
      { nombre: 'Ventilador', w: 60, h: 6, noche: 4, dias: 30, sim: 'Sí', motor: 'Sí' },
      { nombre: 'Aire acondicionado 9.000 BTU (inverter)', w: 800, h: 6, noche: 4, dias: 30, sim: 'Sí', motor: 'Sí' },
      { nombre: 'Aire acondicionado 12.000 BTU (inverter)', w: 1100, h: 6, noche: 4, dias: 30, sim: 'Sí', motor: 'Sí' }
    ]
  },
  {
    grupo: 'Bombeo y finca',
    equipos: [
      { nombre: 'Motobomba 1/2 HP', w: 370, h: 1, noche: 0, dias: 30, sim: 'No', motor: 'Sí' },
      { nombre: 'Motobomba 1 HP', w: 750, h: 1, noche: 0, dias: 30, sim: 'No', motor: 'Sí' },
      { nombre: 'Motobomba 2 HP', w: 1500, h: 1, noche: 0, dias: 30, sim: 'No', motor: 'Sí', nota: 'A 220 V. Confirme la placa: el arranque define el inversor.' },
      { nombre: 'Despulpadora de café', w: 750, h: 2, noche: 0, dias: 20, sim: 'No', motor: 'Sí', nota: 'Pregunte los días de cosecha al mes.' },
      { nombre: 'Picapasto', w: 1500, h: 1, noche: 0, dias: 15, sim: 'No', motor: 'Sí' },
      { nombre: 'Ordeñadora', w: 750, h: 2, noche: 1, dias: 30, sim: 'No', motor: 'Sí' },
      { nombre: 'Tanque de enfriamiento de leche', w: 1500, h: 8, noche: 4, dias: 30, sim: 'Sí', motor: 'Sí', nota: 'Carga grande y continua: confirme con Ingeniería.' }
    ]
  }
];

export function buscarTipico(nombre) {
  for (const g of EQUIPOS_TIPICOS) {
    const e = g.equipos.find(x => x.nombre === nombre);
    if (e) return e;
  }
  return null;
}

// Fila del listado a partir de un equipo típico (marcada para confirmar)
export function equipoDesdeTipico(t, cantidad = 1) {
  return {
    name: t.nombre,
    power: t.w,
    qty: cantidad,
    hours: t.h,
    nightHours: t.noche,
    days: t.dias,
    simultaneous: t.sim,
    motor: t.motor,
    hp: 0,
    tipicoW: t.w
  };
}
