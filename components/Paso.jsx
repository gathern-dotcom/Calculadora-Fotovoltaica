'use client';

// Un paso de un proceso en orden: número sobre la línea vertical (escritorio) y hoja blanca con el contenido.
export default function Paso({ n, titulo, ayuda, extra, children, ...resto }) {
  return (
    <section className="paso" {...resto}>
      <span className="paso-num paso-num-riel" aria-hidden="true">{n}</span>
      <div className="hoja">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="flex items-center gap-3 text-[16px] font-bold text-[#1E2A40] m-0">
            <span className="paso-num paso-num-movil" aria-hidden="true">{n}</span>
            {titulo}
          </h2>
          {extra}
        </div>
        {ayuda && <p className="text-[13px] text-brand-muted mt-1 mb-0 max-w-[70ch]">{ayuda}</p>}
        <div className="mt-4">{children}</div>
      </div>
    </section>
  );
}
