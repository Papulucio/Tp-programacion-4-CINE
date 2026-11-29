# Requerimientos TP 1 — Programación IV 2026 C2

## Consigna general

El proyecto debe implementar una aplicación web completa para una cadena de cines, con arquitectura cliente/servidor, base de datos relacional, autenticación, autorización por roles, panel de administración, experiencia de compra, funcionalidades de apoyo y despliegue público.

La entrega debe estar versionada en GitHub y publicada en Vercel. El repositorio del grupo es `https://github.com/Papulucio/Tp-programacion-4-CINE` y el despliegue es `https://tp-programacion-4-cine-papulucio.vercel.app`.

## 1. Cartelera y funciones

- Listado de películas vigentes con información de cartelera.
- Consulta de funciones por película, sala, fecha y horario.
- Visualización de disponibilidad de butacas por función.
- Mapa general del cine con salas y butacas, diferenciando butacas estándar, accesibles y VIP.
- Actualización de ocupación en tiempo real.
- Control de solapamiento de funciones por sala y horario.
- Programación de tareas automáticas para mantener estados coherentes.

## 2. Venta de entradas

- Selección de función y butacas.
- Cálculo de precio según tipo de butaca y promociones/cupones.
- Compra inline con pago simulado por transferencia.
- Generación de ticket con código QR.
- Validación del QR al ingreso por personal autorizado.
- Prevención de doble venta de una butaca.
- Lista de espera cuando una función está agotada, con posición y estado.

## 3. Usuarios y perfiles

- Registro e inicio de sesión con Supabase Auth.
- Perfil con datos personales, reservas, compras, reseñas y cupones.
- Activación de notificaciones push desde el perfil.
- Historial de listas de espera del usuario.

## 4. Roles y permisos

- Roles funcionales: administrador, analista, cliente y empleado.
- RBAC dinámico con módulos y acciones: ver, crear, editar, eliminar y validar.
- Alta de roles y edición de permisos desde el panel SuperAdmin.
- Asignación de roles a usuarios.
- Rutas protegidas por autenticación y permisos.
- Menú adaptado al perfil del usuario autenticado.
- Auditoría de acciones administrativas.

## 5. Panel de administración

- Gestión de películas, salas, funciones, precios y productos de candy.
- Gestión de cupones, promociones y campañas.
- Revisión de propuestas de películas enviadas por clientes.
- Creación de una película a partir de una propuesta aceptada.
- Gráficos de ventas por día/semana/mes y productos más vendidos.
- Reportes de ventas, ocupación, cancelaciones e ingresos.
- Generación de reportes en PDF y exportación a Excel/CSV.
- Consulta y gestión de la lista de espera.

## 6. Candy y promociones

- Catálogo de productos con stock y precios.
- Compra de productos desde el flujo de venta.
- Cupones con porcentaje o monto fijo, vigencia y uso.
- Campañas automáticas y tareas programadas.

## 7. Notificaciones

- Notificaciones internas por usuario.
- Activación de Web Push con VAPID.
- Envío real de notificaciones push mediante Edge Function.
- Programación automática del envío de notificaciones pendientes.
- Registro de suscripciones push por usuario.

## 8. Calidad y despliegue

- Progreso documentado en README, con instrucciones de instalación, variables de entorno, credenciales de prueba y despliegue.
- Pruebas automatizadas.
- Build de producción sin errores.
- Aplicación publicada en Vercel.
- Base de datos Supabase con migraciones, RLS, triggers, funciones RPC y tareas programadas.
- Uso de lazy loading para rutas y optimización de recursos.

## Credenciales de prueba

- `admin@cine.com` / `admin123`
- `empleado@cine.com` / `empleado123`
- `cliente@cine.com` / `cliente123`
- `analista@cine.com` / `analista123`
