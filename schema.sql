-- ============================================================
-- Esquema de base de datos para Supabase
-- Control de Acceso Residencial con QR y Pagos
-- Ejecutar en el SQL Editor de Supabase
-- ============================================================

-- 1. Tabla de usuarios
create table if not exists usuarios (
  id uuid default gen_random_uuid() primary key,
  nombre text not null,
  email text unique not null,
  password_hash text not null,
  rol text check (rol in ('residente', 'seguridad', 'oficina')) not null,
  apartamento text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Tabla de visitas (QR)
create table if not exists visitas (
  id uuid default gen_random_uuid() primary key,
  token text unique not null,
  residente_id uuid references usuarios(id),
  residente_nombre text,
  residente_apartamento text,
  nombre_visitante text not null,
  apartamento text not null,
  motivo text default '',
  fecha_valida date,
  usado boolean default false,
  fecha_uso timestamp with time zone,
  fecha_creacion timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. Tabla de historial de accesos
create table if not exists historial (
  id uuid default gen_random_uuid() primary key,
  visita_id uuid references visitas(id),
  tipo text check (tipo in ('permitido', 'denegado')) not null,
  observacion text,
  fecha timestamp with time zone default timezone('utc'::text, now()) not null,
  usuario text
);

-- 4. Tabla de notificaciones (visita sin aviso)
create table if not exists notificaciones (
  id uuid default gen_random_uuid() primary key,
  residente_id uuid references usuarios(id),
  residente_nombre text,
  residente_apartamento text,
  nombre_visitante text not null,
  mensaje text default '',
  leido boolean default false,
  fecha_creacion timestamp with time zone default timezone('utc'::text, now()) not null,
  notificado_por text
);

-- 5. Tabla de visitas recurrentes (empleados, repartidores, etc.)
create table if not exists visitas_recurrentes (
  id uuid default gen_random_uuid() primary key,
  residente_id uuid references usuarios(id),
  nombre_persona text not null,
  tipo text check (tipo in ('empleado', 'repartidor', 'otro')) default 'empleado',
  token text unique not null,
  dias_validos text[] default array['lunes','martes','miercoles','jueves','viernes','sabado','domingo'],
  hora_inicio time default '06:00',
  hora_fin time default '22:00',
  fecha_expiracion timestamp with time zone,
  activo boolean default true,
  fecha_creacion timestamp with time zone default timezone('utc'::text, now()) not null
);
alter table visitas_recurrentes disable row level security;

-- 6. Tabla de comprobantes de pago
create table if not exists comprobantes (
  id uuid default gen_random_uuid() primary key,
  residente_id uuid references usuarios(id),
  residente_nombre text,
  residente_apartamento text,
  archivo text,
  nombre_original text,
  ruta text,
  factura_oficina text,
  nombre_factura text,
  ruta_factura text,
  mes integer,
  ano integer,
  monto numeric default 0,
  concepto text default '',
  estado text check (estado in ('pendiente', 'aprobado', 'rechazado')) default 'pendiente',
  fecha_subida timestamp with time zone default timezone('utc'::text, now()) not null,
  fecha_revision timestamp with time zone,
  revisado_por text,
  observacion text default ''
);

-- ============================================================
-- Datos de prueba (usuarios demo)
-- ============================================================

-- Contraseña para todos: 1234 (hash bcrypt: $2b$12$9aON0c3oFgpykfP9K2oMJeSC2x1VEzAM1A6pFkyWyJ4WOarrF.xIK)
insert into usuarios (nombre, email, password_hash, rol, apartamento) values
  ('Admin Seguridad', 'seguridad@residencial.com', '$2b$12$9aON0c3oFgpykfP9K2oMJeSC2x1VEzAM1A6pFkyWyJ4WOarrF.xIK', 'seguridad', 'Garita'),
  ('Juan Pérez', 'juan@email.com', '$2b$12$9aON0c3oFgpykfP9K2oMJeSC2x1VEzAM1A6pFkyWyJ4WOarrF.xIK', 'residente', 'A-101'),
  ('Oficina Residencial', 'oficina@residencial.com', '$2b$12$9aON0c3oFgpykfP9K2oMJeSC2x1VEzAM1A6pFkyWyJ4WOarrF.xIK', 'oficina', 'Oficina')
on conflict (email) do nothing;

-- Habilitar RLS opcional (desactivado por simplicidad en este ejemplo)
alter table usuarios disable row level security;
alter table visitas disable row level security;
alter table historial disable row level security;
alter table notificaciones disable row level security;
alter table comprobantes disable row level security;
alter table visitas_recurrentes disable row level security;
