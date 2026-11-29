# TpCine - Sistema de Gestión Cinematográfica (PWA)

Aplicación web progresiva (PWA) desarrollada en Angular + Supabase para la administración integral, venta de entradas, combos de Candy Bar y mapa de butacas en tiempo real para salas de cine.

## Enlaces del Proyecto
- **Repositorio GitHub:** [https://github.com/Papulucio/Tp-programacion-4-CINE](https://github.com/Papulucio/Tp-programacion-4-CINE)
- **Aplicación en Producción (Vercel):** [https://tp-programacion-4-cine-papulucio.vercel.app](https://tp-programacion-4-cine-papulucio.vercel.app)

---

## Usuarios demo

| Rol | Email | Contraseña |
|---|---|---|
| Admin | `admin@cine.com` | `admin123` |
| Empleado | `empleado@cine.com` | `empleado123` |
| Cliente | `cliente@cine.com` | `cliente123` |
| Analista | `analista@cine.com` | `analista123` |

El perfil se crea automáticamente desde `auth.users` mediante el trigger `on_auth_user_created` y la función `public.crear_perfil_desde_auth()`.

---

## Arquitectura y Decisiones Técnicas

### 1. Frontend: Angular standalone
- **Standalone Components + lazy loading:** rutas cargadas bajo demanda con `loadComponent`.
- **Signals & Reactive State:** estado reactivo de sesión, roles, carrito, notificaciones y mapa de butacas.
- **Auth real:** `AuthService` usa Supabase Auth y `public.tiene_permiso()` para RBAC.
- **Service Worker & PWA:** `@angular/service-worker` con `ngsw-config.json`, `manifest.webmanifest` e icono propio; se registra solo en producción.
- **Notificaciones:** permiso de Notification API, suscripción Web Push cuando se configura VAPID y notificaciones locales de prueba mientras tanto.

### 2. Backend & Base de Datos: Supabase
- **PostgreSQL & RLS:** persistencia de usuarios, funciones, reservas, ventas, auditoría y notificaciones.
- **RPC SECURITY DEFINER:** operaciones críticas (`registrar_venta`, `validar_qr`, `canjear_recompensa`, etc.) centralizadas y auditadas.
- **Realtime Subscriptions:** actualización en tiempo real de `reservas_butacas` por función.
- **Mantenimiento automático:** `pg_cron` ejecuta `public.ejecutar_tareas_programadas()` cada minuto para liberar reservas vencidas, rotar lista de espera, actualizar cartelera y enviar notificaciones de preventa.

### 3. Asignación Automática de Salas
`public.crear_funcion_segura(p_datos jsonb)` valida horarios y duración de la película + 30 minutos de limpieza para evitar solapamientos en una misma sala.

---

## Funcionalidades Principales

1. **Cartelera e Interacción:**
   - Top 3 de películas más vistas, buscador y filtrado por género.
   - Próximos estrenos, alertas por película y preventa con avisos a los 7 días, 1 día y día del estreno.
   - Restricción de compra según edad verificada del perfil.
   - Reseñas y propuestas de películas.

2. **Mapa de Butacas en Tiempo Real:**
   - Filas A–T, adaptadas en J/K y VIP en R/S/T con recargo.
   - Bloqueo y liberación de asientos con expiración automática.

3. **Candy Bar, Cupones y Fidelización:**
   - Venta individual y combos especiales con el mismo QR de la entrada.
   - Cupón de bienvenida, descuentos por frecuencia y cupón para mayores de 50.
   - 1 punto por peso consumido, catálogo de recompensas y crédito por cancelaciones.

4. **Entradas PDF y Validación por QR:**
   - Entrada con QR navegable en `/ticket/:id` y descarga PDF.
   - Módulo de empleados con `validar_qr()` e invalidación de un solo uso.

5. **Panel Administrativo:**
   - Alta de funciones, productos, cupones, combos y configuración de preventa.
   - Reportes de facturación, películas más vistas, candy más vendido, exportación PDF/Excel y log de auditoría.

---

## Desarrollo

```bash
npm install
npm start
npm run build
npm test -- --watch=false
```

Variables de entorno en `src/environments.ts`: URL y clave publicable de Supabase, flag `production` y `vapidPublicKey` opcional.

## Verificación
- `npm run build`: compilación de producción correcta con service worker generado.
- `npm test -- --watch=false`: 11 archivos / 12 pruebas en verde.
- Advisors de Supabase: health limpio; security/performance sin bloqueantes (quedanWarnings informativos de RBAC/índices no usados y protección de contraseñas filtradas desactivada, configurable desde el dashboard).
