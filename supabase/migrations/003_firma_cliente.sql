-- =========================================================================
-- FASE 2.1 — Firma del cliente en pantalla
-- La imagen de la firma se guarda en el bucket "visitas" como una foto de
-- categoría "firma_cliente"; aquí quedan el nombre, la cédula y la fecha.
-- Ejecutar después de 002_visitas_campo.sql. Se puede ejecutar más de una vez.
-- =========================================================================
alter table public.visitas
  add column if not exists firma jsonb;

comment on column public.visitas.firma is
  '{ nombre, cedula, firmado_en } de quien firmó en pantalla; imagen en fotos (categoria firma_cliente)';
