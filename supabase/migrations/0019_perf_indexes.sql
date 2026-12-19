-- Índices para acelerar el panel admin y la app del cobrador:
-- los viajes se filtran y ordenan constantemente por fecha de salida,
-- y el cobrador siempre busca "sus" viajes recientes.
create index if not exists idx_trips_departure on trips (departure_at desc);
create index if not exists idx_trips_cobrador_departure on trips (cobrador_id, departure_at desc);
create index if not exists idx_trips_status on trips (status) where status = 'in_progress';
