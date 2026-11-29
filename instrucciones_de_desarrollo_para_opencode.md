# Especificaciones Técnicas y Roadmap de Desarrollo

Este documento contiene las instrucciones detalladas para la refactorización, corrección de errores y desarrollo de nuevas funcionalidades del sistema de gestión de cine. Las tareas están priorizadas por impacto crítico en la infraestructura, lógica de negocio y experiencia de usuario.

---

## 1. Infraestructura, Base de Datos y Deploy (Prioridad Crítica)

### 1.1 Sincronización Vercel <-> Supabase
- **Problema actual:** El proyecto desplegado en Vercel no mantiene una comunicación constante/efectiva con Supabase (ej. al registrar un usuario, no se impacta correctamente en la tabla `perfiles`).
- **Requerimiento:** 
  - Auditar las variables de entorno en Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
  - Verificar y corregir los *Triggers* y funciones de PostgreSQL en Supabase (específicamente el trigger `on_auth_user_created` que inserta registros en `public.perfiles`).
  - Revisar las políticas de Row Level Security (RLS) para asegurar que los usuarios autenticados y los procesos del servidor tengan los permisos adecuados de lectura/escritura.

### 1.2 Implementación de PWA (Progressive Web App)
- **Requerimiento:** Configurar el proyecto como una PWA completa.
  - Crear y configurar el archivo `manifest.json` (iconos, colores, `display: standalone`, `start_url`).
  - Implementar un Service Worker para el cacheo de assets estáticos y soporte básico offline.
  - Habilitar la infraestructura necesaria para **Notificaciones Push** (Web Push API / Service Worker push events), indispensable para las alertas de preventa, lista de espera y cancelaciones.

### 1.3 Optimización y Rendimiento (Lazy Loading)
- **Requerimiento:** Implementar *Lazy Loading* (carga diferida) a nivel de componentes, rutas e imágenes.
  - *Contexto técnico:* Evita cargar todo el bundle de JavaScript y los pósters en alta resolución de la cartelera al inicio, reduciendo drásticamente el tiempo de carga inicial (FCP/LCP) y el consumo de datos móviles, mejorando el SEO y la fluidez en dispositivos de gama baja.
  - Aplicar `lazy()` / `Suspense` (o `next/dynamic` según el framework) en vistas pesadas (ej. panel de administración, selector de butacas, gráficos de reportes) y atributo `loading="lazy"` en imágenes de películas y candy.

### 1.4 Automatización y Calidad de Código
- **Requerimiento:** Auditar el código base actual para eliminar procesos manuales repetitivos y deuda técnica.
  - Implementar cron jobs o funciones programadas (Supabase `pg_cron` o Edge Functions) para tareas automáticas: liberación de butacas reservadas que expiraron sin pago, expiración de turnos de lista de espera (15 min), y disparo de notificaciones de preventa.

---

## 2. Lógica de Salas, Butacas y Funciones

### 2.1 Validación de Superposición de Salas y Funciones
- **Requerimiento:** Bloquear la creación o edición de funciones que se superpongan en la misma sala.
  - **Lógica:** Antes de guardar una función en la sala $X$, validar que el rango `[hora_inicio, hora_inicio + duracion_pelicula + tiempo_limpieza]` no intersecte con ninguna otra función activa en esa misma sala.

### 2.2 Diseño y Selección Obligatoria de Butacas
- **Requerimiento:** 
  - Rediseñar la interfaz visual del mapa de butacas para que sea intuitiva, responsiva y clara (diferenciando estados: disponible, seleccionada, ocupada, reservada temporalmente).
  - **Validación estricta:** El flujo de compra no puede avanzar al paso de Candy o Pago si el cliente no ha seleccionado explícitamente al menos una butaca (cantidad de butacas debe coincidir con cantidad de entradas).

### 2.3 Distribución de Butacas en Tiempo Real
- **Requerimiento:** Implementar **Supabase Realtime** (WebSockets / Postgres Changes) en la tabla de reservas/butacas por función.
  - Si dos clientes están viendo la misma función y uno selecciona/compra la butaca `F5`, el otro usuario debe verla bloqueada instantáneamente sin recargar la página.

### 2.4 Cancelación Atómica de Funciones (Admin)
- **Requerimiento:** Permitir al administrador suspender una función completa por problemas técnicos.
  - **Transacción Atómica (RPC en PostgreSQL):** Esta operación debe ejecutarse dentro de una única transacción SQL (`BEGIN ... COMMIT` / `ROLLBACK` en caso de error) para garantizar que se procese a todos los afectados o a ninguno:
    1. Cambiar estado de la función a `CANCELADA`.
    2. Calcular el monto total pagado por cada entrada vendida (incluyendo combos de Candy asociados a esa orden).
    3. Acreditar dicho monto como **saldo a favor (crédito)** en el perfil de cada usuario afectado.
    4. Liberar todas las butacas asociadas.
    5. Generar registro de notificación para cada usuario afectado.
  - **Flujo del Cliente afectado:** Al recibir la notificación e ingresar, ofrecerle un acceso directo para reubicarse en otra función de la misma película utilizando su crédito disponible.

### 2.5 Lista de Espera para Funciones Agotadas
- **Requerimiento:** Sistema de cola para funciones con 0 butacas disponibles.
  - **Cliente:** Botón "Anotarme en lista de espera" si la función está llena. En su perfil, debe poder ver en qué listas está anotado y su posición actual (ej. `#2 en la fila`).
  - **Automatización de liberación:** Si se cancela una compra y se libera una butaca, el sistema dispara automáticamente una **notificación push** al usuario en posición `#1`. Este usuario tiene **15 minutos** exclusivos para completar la compra; si no lo hace, el sistema pasa el turno al `#2` automáticamente.
  - **Admin:** Visualizar la cantidad de usuarios en espera por cada función en el panel de gestión.

---

## 3. Flujo de Compras, Pagos y Preventas

### 3.1 Lógica y Notificaciones de Preventa
- **Requerimiento:** 
  - Permitir configurar películas/funciones en estado `PREVENTA` con una fecha/hora de lanzamiento.
  - Implementar un sistema de alertas/notificaciones push automáticas que avisen a los usuarios cuando falte poco tiempo (ej. 24h o 1h antes) para que se habilite la venta de una película próxima.

### 3.2 Detalle de Métodos de Pago
- **Requerimiento:** Clarificar y estructurar el checkout detallando explícitamente las opciones de pago disponibles:
  - Tarjeta de Crédito.
  - Tarjeta de Débito.
  - Transferencia Bancaria (mostrar CBU/Alias y permitir adjuntar comprobante o validar referencia).
  - Uso de **Crédito en cuenta** (proveniente de cancelaciones de funciones).
  - Guardar el método utilizado en el registro de la transacción para reportes.

### 3.3 Corrección del Cupón de Bienvenida
- **Problema actual:** El cupón de bienvenida puede reutilizarse múltiples veces.
- **Requerimiento:** 
  - Crear una tabla de registro `cupones_usados` (relacionando `user_id` y `cupon_id`) o un flag booleano en la tabla `perfiles` (`cupon_bienvenida_usado`).
  - Validar en el backend (antes de aplicar el descuento y al confirmar el pago) que el usuario no haya utilizado previamente este beneficio. Restringir estrictamente a **1 uso por cuenta**.

### 3.4 Lectura y Redirección de Códigos QR
- **Problema actual:** Al escanear el QR de la entrada con la cámara de un celular, arroja error y no redirige a la página.
- **Requerimiento:** 
  - Asegurar que el contenido codificado en el QR sea una URL absoluta válida apuntando al dominio de producción en Vercel (ej. `https://tu-proyecto.vercel.app/ticket/[id_ticket]`), evitando rutas relativas o `localhost`.
  - Crear la ruta pública/protegida `/ticket/[id_ticket]` que valide el estado del ticket (Válido, Ya utilizado, Cancelado) y muestre el detalle de la entrada al escanearse.

---

## 4. Funcionalidades de Cliente y Comunidad

### 4.1 Sección "Mis Películas" y Sistema de Reseñas
- **Requerimiento:** 
  - Crear una vista en el perfil del cliente llamada **"Mis Películas"**, filtrando el historial de entradas de funciones que ya hayan finalizado (historial de películas vistas).
  - Habilitar la funcionalidad de **Reseñar Películas**: permitir que cualquier cliente deje una calificación (ej. 1 a 5 estrellas) y un comentario escrito sobre cualquier película del catálogo. Mostrar el promedio de calificaciones y las reseñas en el detalle de cada película.

### 4.2 Propuestas de Películas por Clientes
- **Requerimiento:** Permitir que los clientes sugieran películas que no están en cartelera.
  - **Restricción:** Cada cliente puede tener **solo 1 propuesta activa (pendiente)** a la vez.
  - **Formulario:** Título de la película, descripción/sinopsis, y justificación de por qué quieren verla en el cine.
  - **Flujo Admin:** 
    - Vista para listar propuestas pendientes con opciones de **Aceptar** o **Rechazar**.
    - **Acción al Aceptar:** Redirigir automáticamente al formulario de "Crear Nueva Película" pre-rellenando los campos con el título y descripción enviados por el cliente.

---

## 5. Administración y Seguridad

### 5.1 Sistema de Roles y Permisos Granulares (RBAC)
- **Problema actual:** El sistema de roles es rígido/acotado.
- **Requerimiento:** Implementar un sistema de Control de Acceso Basado en Roles dinámicos:
  - Crear tablas `roles`, `permisos` (ej. `ver_reportes`, `gestionar_cartelera`, `cancelar_funciones`, `gestionar_propuestas`, `gestionar_usuarios`) y `rol_permisos`.
  - Desde el panel de SuperAdmin, permitir **crear roles personalizados** (ej. "Auditor de Reportes"), marcar qué módulos/acciones tiene permitidos, y asignar dicho rol a cualquier usuario registrado.
  - Proteger tanto las rutas del frontend como los endpoints/políticas RLS en el backend verificando estos permisos.