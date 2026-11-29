import { Injectable, computed, inject, signal } from '@angular/core';
import { Pelicula } from '../models/pelicula';
import { Resenia } from '../models/resenia';
import { Producto } from '../models/producto';
import { Cupon } from '../models/cupon';
import { Funcion } from '../models/funcion';
import { Recompensa, Canje, ComboEspecial } from '../models/fidelizacion';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';

export interface Ticket {
  id: number;
  codigoQr: string;
  usuarioEmail: string;
  peliculaNombre: string;
  peliculaId?: number;
  funcionId?: number;
  frecuencia: string;
  metodoPago?: string;
  fechaHoraFuncion: string;
  productosCandy: string[];
  montoTotal: number;
  validadoEntrada: boolean;
  validadoCandy: boolean;
  estado: 'ACTIVO' | 'CANCELADO';
}

export interface LogAuditoria {
  id: number;
  fechaHora: string;
  accion: string;
  usuario: string;
  detalle: string;
}

export interface Notificacion {
  id: number;
  tipo: string;
  titulo: string;
  cuerpo: string;
  leida: boolean;
  datos: Record<string, unknown>;
  creadoEn: string;
}

export interface ListaEspera {
  id: number;
  funcionId: number;
  usuarioEmail: string;
  cantidad: number;
  estado: string;
  posicion: number;
  createdAt: string;
}

export interface Propuesta {
  id: number;
  titulo: string;
  sinopsis: string;
  motivo: string;
  usuarioEmail: string;
  estado: string;
  createdAt: string;
}

export interface Modulo {
  codigo: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

export interface PermisoRol {
  rol: string;
  modulo: string;
  accion: string;
  permitido: boolean;
}

export interface PerfilUsuario {
  id: string;
  email: string;
  nombre: string;
  rol: string;
}

@Injectable({ providedIn: 'root' })
export class CineService {
  private readonly client = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);

  private readonly peliculas = signal<Pelicula[]>([]);
  private readonly resenias = signal<Resenia[]>([]);
  private readonly productosCandy = signal<Producto[]>([]);
  private readonly cupones = signal<Cupon[]>([]);
  private readonly funciones = signal<Funcion[]>([]);
  private readonly tickets = signal<Ticket[]>([]);
  private readonly puntosUsuario = signal<number>(0);
  private readonly creditoUsuario = signal<number>(0);
  private readonly historialCanjes = signal<Canje[]>([]);
  private readonly recompensas = signal<Recompensa[]>([]);
  private readonly combosEspeciales = signal<ComboEspecial[]>([]);
  private readonly logsAuditoria = signal<LogAuditoria[]>([]);
  private readonly notificaciones = signal<Notificacion[]>([]);
  private readonly listasEspera = signal<ListaEspera[]>([]);
  private readonly propuestas = signal<Propuesta[]>([]);
  private readonly roles = signal<string[]>([]);
  private readonly modulos = signal<Modulo[]>([]);
  private readonly permisosRol = signal<PermisoRol[]>([]);
  private readonly perfiles = signal<PerfilUsuario[]>([]);

  readonly datosListos = signal(false);

  peliculasMasVendidas = computed(() =>
    [...this.peliculas()].sort((a, b) => b.ventasTotales - a.ventasTotales).slice(0, 3)
  );

  constructor() {
    void this.cargarDatosDesdeSupabase();
    void this.cargarFuncionesDesdeSupabase();
  }

  async cargarDatosDesdeSupabase(): Promise<void> {
    const uid = this.auth.sesion()?.user.id ?? null;
    const email = this.auth.email() || null;

    const [
      peliculasRes,
      generosRes,
      peliculaGenerosRes,
      reseniasRes,
      productosRes,
      cuponesRes,
      combosRes,
      recompensasRes,
      canjesRes,
      logsRes,
      ticketsRes,
      notificacionesRes,
      listasRes,
      propuestasRes,
      rolesRes,
      modulosRes,
      permisosRes,
      perfilesRes
    ] = await Promise.all([
      this.client.from('peliculas').select('*'),
      this.client.from('generos').select('id, nombre'),
      this.client.from('pelicula_generos').select('pelicula_id, genero_id'),
      this.client.from('resenias').select('*'),
      this.client.from('productos').select('*').eq('activo', true),
      this.client.from('cupones').select('*').eq('activo', true),
      this.client.from('combos_especiales').select('*').eq('activo', true),
      this.client.from('recompensas').select('*').eq('activa', true),
      this.client.from('canjes').select('*').order('fecha', { ascending: false }),
      this.client.from('logs_auditoria').select('*').order('fecha_hora', { ascending: false }).limit(200),
      this.client.from('tickets').select('*').order('fecha_venta', { ascending: false }),
      uid
        ? this.client.from('notificaciones').select('*').eq('usuario_id', uid).order('creado_en', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      this.client.from('listas_espera').select('*').order('created_at', { ascending: true }),
      this.client.from('propuestas_peliculas').select('*').order('created_at', { ascending: false }),
      this.client.from('roles').select('nombre').eq('activo', true).order('nombre'),
      this.client.from('modulos').select('*').eq('activo', true).order('codigo'),
      this.client.from('rol_permisos').select('rol, modulo, accion, permitido').order('rol').order('modulo').order('accion'),
      this.client.from('perfiles').select('id, email, nombre, rol').order('email')
    ]);

    const nombresGeneros = new Map<number, string>(
      (generosRes.data ?? []).map((g: any) => [g.id, g.nombre])
    );
    const generosPorPelicula = new Map<number, string[]>();
    for (const enlace of peliculaGenerosRes.data ?? []) {
      const lista = generosPorPelicula.get(enlace.pelicula_id) ?? [];
      const nombre = nombresGeneros.get(enlace.genero_id);
      if (nombre) lista.push(nombre);
      generosPorPelicula.set(enlace.pelicula_id, lista);
    }

    this.peliculas.set(
      (peliculasRes.data ?? []).map((p: any) => this.mapPelicula(p, generosPorPelicula.get(p.id) ?? []))
    );

    this.resenias.set(
      (reseniasRes.data ?? []).map((r: any) => ({
        id: r.id,
        peliculaId: r.pelicula_id,
        usuarioNombre: r.usuario_nombre ?? r.usuario_email ?? 'Usuario',
        estrellas: r.estrellas,
        comentario: r.comentario,
        fecha: r.fecha ?? ''
      }))
    );

    this.productosCandy.set(
      (productosRes.data ?? []).map((p: any) => ({
        id: p.id,
        nombre: p.nombre,
        precio: Number(p.precio),
        categoria: p.categoria,
        imagenUrl: p.imagen_url ?? ''
      }))
    );

    this.cupones.set(
      (cuponesRes.data ?? []).map((c: any) => ({
        id: c.id,
        codigo: c.codigo,
        porcentajeDescuento: Number(c.porcentaje_descuento ?? c.porcentaje ?? 0),
        soloMayores50: Boolean(c.solo_mayores50)
      }))
    );

    this.combosEspeciales.set(
      (combosRes.data ?? []).map((c: any) => ({
        id: c.id,
        nombre: c.nombre,
        descripcion: c.descripcion ?? '',
        precio: Number(c.precio),
        imagenUrl: c.imagen_url ?? undefined
      }))
    );

    this.recompensas.set(
      (recompensasRes.data ?? []).map((r: any) => ({
        id: r.id,
        nombre: r.nombre,
        tipo: r.tipo,
        puntosRequeridos: r.puntos_requeridos
      }))
    );

    this.historialCanjes.set(
      (canjesRes.data ?? []).map((c: any) => ({
        id: c.id,
        usuarioEmail: c.usuario_email,
        recompensaNombre: this.recompensas().find(r => r.id === c.recompensa_id)?.nombre ?? `Recompensa #${c.recompensa_id}`,
        puntosUtilizados: c.puntos_utilizados,
        fecha: c.fecha
      }))
    );

    this.logsAuditoria.set(
      (logsRes.data ?? []).map((l: any) => ({
        id: l.id,
        fechaHora: l.fecha_hora,
        accion: l.accion,
        usuario: l.usuario ?? l.usuario_email ?? 'sistema',
        detalle: l.detalle
      }))
    );

    this.tickets.set((ticketsRes.data ?? []).map((t: any) => this.mapTicket(t)));

    this.notificaciones.set(
      (notificacionesRes.data ?? []).map((n: any) => ({
        id: n.id,
        tipo: n.tipo,
        titulo: n.titulo,
        cuerpo: n.cuerpo ?? '',
        leida: n.leida,
        datos: n.datos ?? {},
        creadoEn: n.creado_en
      }))
    );

    const posiciones = new Map<number, number>();
    const activas = (listasRes.data ?? [])
      .filter((l: any) => ['activa', 'invitada'].includes(l.estado))
      .sort((a: any, b: any) =>
        String(a.created_at).localeCompare(String(b.created_at)) || Number(a.id) - Number(b.id));
    for (const [indice, lista] of activas.entries()) {
      posiciones.set(Number(lista.id), indice + 1);
    }
    this.listasEspera.set(
      (listasRes.data ?? []).map((l: any) => ({
        id: Number(l.id),
        funcionId: Number(l.funcion_id),
        usuarioEmail: l.usuario_email ?? '',
        cantidad: Number(l.cantidad_butacas ?? 1),
        estado: l.estado,
        posicion: posiciones.get(Number(l.id)) ?? 0,
        createdAt: l.created_at ?? ''
      }))
    );

    this.propuestas.set(
      (propuestasRes.data ?? []).map((p: any) => ({
        id: Number(p.id),
        titulo: p.titulo ?? '',
        sinopsis: p.sinopsis ?? '',
        motivo: p.motivo ?? '',
        usuarioEmail: p.usuario_email ?? '',
        estado: p.estado ?? 'pendiente',
        createdAt: p.created_at ?? ''
      }))
    );

    this.roles.set((rolesRes.data ?? []).map((r: any) => String(r.nombre)));
    this.modulos.set(
      (modulosRes.data ?? []).map((m: any) => ({
        codigo: String(m.codigo),
        nombre: m.nombre ?? m.codigo,
        descripcion: m.descripcion ?? '',
        activo: Boolean(m.activo)
      }))
    );
    this.permisosRol.set(
      (permisosRes.data ?? []).map((p: any) => ({
        rol: String(p.rol),
        modulo: String(p.modulo),
        accion: String(p.accion),
        permitido: Boolean(p.permitido)
      }))
    );
    this.perfiles.set(
      (perfilesRes.data ?? []).map((p: any) => ({
        id: String(p.id),
        email: p.email ?? '',
        nombre: p.nombre ?? '',
        rol: p.rol ?? 'cliente'
      }))
    );

    if (uid || email) {
      const [{ data: puntos }, { data: credito }] = await Promise.all([
        this.client.rpc('saldo_puntos', { p_usuario_id: uid, p_email: email }),
        this.client.rpc('saldo_credito', { p_usuario_id: uid, p_email: email })
      ]);
      this.puntosUsuario.set(Number(puntos ?? 0));
      this.creditoUsuario.set(Number(credito ?? 0));
    }

    this.datosListos.set(true);
  }

  private mapPelicula(p: any, generos: string[]): Pelicula {
    return {
      id: p.id,
      nombre: p.nombre ?? p.titulo,
      sinopsis: p.sinopsis ?? '',
      duracionMinutos: p.duracion_minutos,
      imagenUrl: p.imagen_url ?? '',
      generos,
      formato: (p.formato ?? '2D') as Pelicula['formato'],
      idioma: (p.idioma ?? 'Castellano') as Pelicula['idioma'],
      ventasTotales: Number(p.ventas_totales ?? 0),
      clasificacionEdad: Number(p.clasificacion_edad ?? 0),
      esProximamente: p.estado === 'proximamente',
      enPreventa: Boolean(p.preventa_activa),
      precioPreventa: p.precio_preventa != null ? Number(p.precio_preventa) : undefined,
      fechaEstreno: p.fecha_estreno ?? undefined
    };
  }

  private mapTicket(t: any): Ticket {
    const datos = t.datos ?? {};
    const butacas = Array.isArray(datos.butacas) ? datos.butacas : [];
    const candy = Array.isArray(datos.candy) ? datos.candy : [];
    const combos = Array.isArray(datos.combos) ? datos.combos : [];
    return {
      id: t.id,
      codigoQr: t.codigo_qr,
      usuarioEmail: t.usuario_email,
      peliculaNombre: this.peliculas().find(p => p.id === t.pelicula_id)?.nombre ?? datos.peliculaNombre ?? `Película #${t.pelicula_id}`,
      peliculaId: t.pelicula_id,
      funcionId: t.funcion_id ?? undefined,
      frecuencia: datos.frecuencia ?? t.frecuencia ?? '',
      fechaHoraFuncion: t.fecha_funcion ?? t.fecha_venta,
      productosCandy: [...butacas.map((b: any) => b.etiqueta ?? `${b.fila}${b.numero}`), ...candy.map((c: any) => `${c.cantidad}x ${c.nombre}`), ...combos.map((c: any) => `${c.cantidad}x ${c.nombre}`)],
      montoTotal: Number(t.monto_total),
      validadoEntrada: Boolean(t.validado_entrada),
      validadoCandy: Boolean(t.validado_candy),
      estado: String(t.estado).toUpperCase() === 'CANCELADO' ? 'CANCELADO' : 'ACTIVO'
    };
  }

  async cargarFuncionesDesdeSupabase(): Promise<void> {
    const { data, error } = await this.client.from('funciones').select('*');
    if (error || !data) return;

    this.funciones.set(
      data.map((f: any) => ({
        id: f.id,
        peliculaId: f.pelicula_id,
        salaId: f.sala_id,
        dias: f.dias ?? [],
        horaInicio: f.hora_inicio,
        horaFin: f.hora_fin ?? '',
        precio: Number(f.precio),
        formato: f.formato ?? '2D',
        idioma: f.idioma ?? 'Castellano'
      }))
    );
  }

  getPeliculas(): Pelicula[] { return this.peliculas(); }
  getPeliculasEnCartelera(): Pelicula[] { return this.peliculas().filter(p => !p.enPreventa && !p.esProximamente); }
  getPeliculasEnPreventa(): Pelicula[] { return this.peliculas().filter(p => p.enPreventa); }
  getPeliculasProximas(): Pelicula[] { return this.peliculas().filter(p => p.esProximamente); }
  getProductosCandy(): Producto[] { return this.productosCandy(); }
  getCupones(): Cupon[] { return this.cupones(); }
  getFunciones(): Funcion[] { return this.funciones(); }
  getTickets(): Ticket[] { return this.tickets(); }
  getPuntosUsuario(): number { return this.puntosUsuario(); }
  getCreditoUsuario(): number { return this.creditoUsuario(); }
  getRecompensas(): Recompensa[] { return this.recompensas(); }
  getHistorialCanjes(): Canje[] { return this.historialCanjes(); }
  getCombosEspeciales(): ComboEspecial[] { return this.combosEspeciales(); }
  getLogsAuditoria(): LogAuditoria[] { return this.logsAuditoria(); }
  getLogActividad(): LogAuditoria[] { return this.logsAuditoria(); }
  getNotificaciones(): Notificacion[] { return this.notificaciones(); }
  getListasEspera(): ListaEspera[] { return this.listasEspera(); }
  getPropuestas(): Propuesta[] { return this.propuestas(); }
  getRoles(): string[] { return this.roles(); }
  getModulos(): Modulo[] { return this.modulos(); }
  getPermisosRol(): PermisoRol[] { return this.permisosRol(); }
  getPerfiles(): PerfilUsuario[] { return this.perfiles(); }

  getMisListasEspera(): ListaEspera[] {
    const uid = this.auth.sesion()?.user.id;
    const email = (this.auth.email() || '').toLowerCase();
    return this.listasEspera().filter(l =>
      Boolean(uid && l.usuarioEmail === email) || email === l.usuarioEmail.toLowerCase());
  }

  obtenerGeneros(): string[] {
    return Array.from(new Set(this.peliculas().flatMap(p => p.generos)));
  }

  obtenerReseniasPorPelicula(peliculaId: number) {
    const lista = this.resenias().filter(r => r.peliculaId === peliculaId);
    const promedio = lista.length > 0
      ? (lista.reduce((acc, r) => acc + r.estrellas, 0) / lista.length).toFixed(1)
      : 'Sin calificaciones';
    return { lista, promedio };
  }

  async agregarResenia(nuevaResenia: Omit<Resenia, 'id' | 'fecha'>): Promise<string> {
    const uid = this.auth.sesion()?.user.id;
    if (!uid) return 'Iniciá sesión para publicar una reseña.';

    const { error } = await this.client.rpc('crear_resenia', {
      p_pelicula_id: nuevaResenia.peliculaId,
      p_usuario_id: uid,
      p_estrellas: nuevaResenia.estrellas,
      p_comentario: nuevaResenia.comentario
    });

    if (error) return error.message;
    await this.cargarDatosDesdeSupabase();
    return 'Reseña publicada.';
  }

  async agregarTicket(nuevoTicket: Omit<Ticket, 'id' | 'validadoEntrada' | 'validadoCandy' | 'estado'>): Promise<{ exito: boolean; mensaje: string; codigoQr?: string; ticketId?: number }> {
    const uid = this.auth.sesion()?.user.id ?? null;
    const funcion = this.funciones().find(f => f.id === nuevoTicket.funcionId)
      ?? this.funciones().find(f => nuevoTicket.frecuencia.includes(f.horaInicio));
    const pelicula = this.peliculas().find(p => p.id === nuevoTicket.peliculaId)
      ?? this.peliculas().find(p => p.nombre === nuevoTicket.peliculaNombre);

    const butacas = nuevoTicket.productosCandy
      .filter(texto => /^[A-T]\d+$/.test(texto))
      .map(texto => ({ fila: texto[0], numero: Number(texto.slice(1)) }));

    const candy = this.productosCandy()
      .map(producto => {
        const match = nuevoTicket.productosCandy.find(texto => texto.includes(producto.nombre));
        const cantidad = match ? Number(match.split('x')[0]) || 0 : 0;
        return { productoId: producto.id, cantidad };
      })
      .filter(item => item.cantidad > 0);

    const combos = this.combosEspeciales()
      .map(combo => {
        const match = nuevoTicket.productosCandy.find(texto => texto.includes(combo.nombre));
        const cantidad = match ? Number(match.split('x')[0]) || 0 : 0;
        return { comboId: combo.id, cantidad };
      })
      .filter(item => item.cantidad > 0);

    const { data, error } = await this.client.rpc('registrar_venta', {
      p_datos: {
        usuarioId: uid ?? undefined,
        usuarioEmail: nuevoTicket.usuarioEmail,
        peliculaId: pelicula?.id,
        funcionId: funcion?.id,
        butacas,
        candy,
        combos,
        metodoPago: nuevoTicket.metodoPago ?? 'efectivo',
        frecuencia: nuevoTicket.frecuencia,
        datos: { frecuencia: nuevoTicket.frecuencia, peliculaNombre: nuevoTicket.peliculaNombre }
      }
    });

    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo registrar la venta.' };

    await this.cargarDatosDesdeSupabase();
    await this.cargarFuncionesDesdeSupabase();
    return {
      exito: true,
      mensaje: resultado.mensaje,
      codigoQr: resultado.codigo_qr,
      ticketId: Number(resultado.ticket_id)
    };
  }

  getReporteFacturacionDiaria() {
    const mapa: Record<string, { entradasVendidas: number; totalFacturado: number }> = {};
    for (const ticket of this.tickets().filter(t => t.estado !== 'CANCELADO')) {
      const fecha = (ticket.fechaHoraFuncion ?? '').split('T')[0] || 'Sin fecha';
      mapa[fecha] ??= { entradasVendidas: 0, totalFacturado: 0 };
      mapa[fecha].entradasVendidas += 1;
      mapa[fecha].totalFacturado += ticket.montoTotal || 0;
    }
    return Object.entries(mapa)
      .map(([fecha, datos]) => ({ fecha, ...datos }))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  getPeliculasMasVistasSemana() {
    return this.contarPeliculasPorPeriodo(7);
  }

  getPeliculasMasVistasMes() {
    return this.contarPeliculasPorPeriodo(30);
  }

  private contarPeliculasPorPeriodo(dias: number) {
    const limite = Date.now() - dias * 24 * 60 * 60 * 1000;
    const conteo = new Map<string, number>();
    for (const ticket of this.tickets()) {
      if (new Date(ticket.fechaHoraFuncion).getTime() >= limite) {
        conteo.set(ticket.peliculaNombre, (conteo.get(ticket.peliculaNombre) ?? 0) + 1);
      }
    }
    return Array.from(conteo, ([pelicula, cantidad]) => ({ pelicula, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
  }

  getProductosCandyMasVendido() {
    const conteo = new Map<string, number>();
    for (const ticket of this.tickets()) {
      for (const producto of ticket.productosCandy) {
        if (/^\d+x /.test(producto)) {
          conteo.set(producto, (conteo.get(producto) ?? 0) + 1);
        }
      }
    }
    const [nombre, cantidad] = Array.from(conteo).sort((a, b) => b[1] - a[1])[0] ?? ['Sin datos', 0];
    return { nombre, cantidad };
  }

  exportarExcelReal(): void {
    const reporte = this.getReporteFacturacionDiaria();
    let csv = 'data:text/csv;charset=utf-8,Fecha,Entradas Vendidas,Total Facturado\r\n';
    reporte.forEach(row => { csv += `${row.fecha},${row.entradasVendidas},$${row.totalFacturado}\r\n`; });
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = 'reporte_facturacion.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    void this.registrarLog('EXPORTAR_EXCEL', 'Reporte de facturación exportado a CSV.');
  }

  exportarPDFReal(): void {
    const reporte = this.getReporteFacturacionDiaria();
    const ventana = window.open('', '', 'height=600,width=800');
    if (!ventana) return;
    ventana.document.write('<html><head><title>Reporte PDF</title></head><body>');
    ventana.document.write('<h2>Reporte de Facturación - CineApp</h2>');
    ventana.document.write('<table border="1" style="border-collapse:collapse;width:100%"><tr><th>Fecha</th><th>Entradas</th><th>Total</th></tr>');
    reporte.forEach(r => ventana.document.write(`<tr><td>${r.fecha}</td><td>${r.entradasVendidas}</td><td>$${r.totalFacturado}</td></tr>`));
    ventana.document.write('</table></body></html>');
    ventana.document.close();
    ventana.print();
    void this.registrarLog('EXPORTAR_PDF', 'Reporte de facturación exportado a PDF.');
  }

  async registrarLog(accion: string, detalle: string, datos: Record<string, unknown> = {}): Promise<void> {
    await this.client.rpc('auditar', {
      p_accion: accion,
      p_detalle: detalle,
      p_usuario_id: this.auth.sesion()?.user.id ?? null,
      p_usuario_email: this.auth.email() || null,
      p_datos: datos
    });
    await this.cargarDatosDesdeSupabase();
  }

  descontarCredito(monto: number): void {
    this.creditoUsuario.update(c => Math.max(0, c - monto));
  }

  async cancelarReserva(ticketId: number, usuarioEmail: string): Promise<{ exito: boolean; mensaje: string }> {
    const ticket = this.tickets().find(t => t.id === ticketId);
    if (!ticket) return { exito: false, mensaje: 'Ticket no encontrado.' };

    const { data, error } = await this.client.rpc('cancelar_ticket', { p_codigo_qr: ticket.codigoQr });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo cancelar.' };

    await this.cargarDatosDesdeSupabase();
    return { exito: true, mensaje: resultado.mensaje ?? `Reserva cancelada. Crédito acreditado a ${usuarioEmail}.` };
  }

  async actualizarPorcentajeCupon(cuponId: number, nuevoPorcentaje: number): Promise<boolean> {
    const { error } = await this.client
      .from('cupones')
      .update({ porcentaje_descuento: nuevoPorcentaje, porcentaje: nuevoPorcentaje })
      .eq('id', cuponId);
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('MODIFICACION_CUPON', `Modificó descuento del cupón #${cuponId} a ${nuevoPorcentaje}%.`);
    return !error;
  }

  async crearCupon(codigo: string, porcentaje: number, soloMayores50: boolean): Promise<boolean> {
    const { error } = await this.client.from('cupones').insert({
      codigo,
      porcentaje,
      porcentaje_descuento: porcentaje,
      solo_mayores50: soloMayores50,
      tipo: 'promocion',
      activo: true
    });
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CREACION_CUPON', `Creó el cupón ${codigo} con ${porcentaje}% de descuento.`);
    return !error;
  }

  async agregarProductoCandy(producto: Producto): Promise<boolean> {
    const { error } = await this.client.from('productos').insert({
      nombre: producto.nombre,
      precio: producto.precio,
      categoria: producto.categoria,
      imagen_url: producto.imagenUrl,
      activo: true
    });
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CREACION_PRODUCTO_CANDY', `Agregó producto: ${producto.nombre}`);
    return !error;
  }

  async crearFuncionAutomatica(
    peliculaId: number,
    dias: string[],
    horaInicio: string,
    precio: number,
    formato = '2D',
    idioma = 'Castellano'
  ): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('crear_funcion_segura', {
      p_datos: { peliculaId, dias, horaInicio, precio, formato, idioma }
    });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo crear la función.' };
    await this.cargarFuncionesDesdeSupabase();
    return { exito: true, mensaje: resultado.mensaje };
  }

  async validarCodigoQr(codigo: string, tipo: 'entrada' | 'candy'): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('validar_qr', { p_codigo: codigo.trim(), p_tipo: tipo });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    await this.cargarDatosDesdeSupabase();
    return {
      exito: Boolean(resultado?.ok),
      mensaje: resultado?.mensaje ?? 'Código no encontrado.'
    };
  }

  acumularPuntos(montoGastado: number): void {
    this.puntosUsuario.update(p => p + Math.floor(montoGastado));
  }

  async canjearRecompensa(recompensaId: number): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('canjear_recompensa', { p_recompensa_id: recompensaId });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo canjear.' };
    await this.cargarDatosDesdeSupabase();
    return {
      exito: true,
      mensaje: `${resultado.mensaje} Código: ${resultado.codigo}`
    };
  }

  async actualizarPuntosRecompensa(recompensaId: number, nuevosPuntos: number): Promise<boolean> {
    const { error } = await this.client
      .from('recompensas')
      .update({ puntos_requeridos: nuevosPuntos })
      .eq('id', recompensaId);
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('MODIFICACION_RECOMPENSA', `Actualizó costo de recompensa #${recompensaId} a ${nuevosPuntos} puntos.`);
    return !error;
  }

  async crearComboEspecial(nombre: string, descripcion: string, precio: number): Promise<boolean> {
    const { error } = await this.client.from('combos_especiales').insert({
      nombre,
      descripcion,
      precio,
      activo: true
    });
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CREACION_COMBO', `Creó nuevo combo especial: ${nombre}`);
    return !error;
  }

  async actualizarConfiguracionPreventa(peliculaId: number, activa: boolean, precio: number, fechaEstreno: string): Promise<boolean> {
    const { error } = await this.client.from('peliculas').update({
      preventa_activa: activa,
      precio_preventa: precio,
      fecha_estreno: fechaEstreno
    }).eq('id', peliculaId);
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CONFIGURACION_PREVENTA', `Configuró preventa de la película #${peliculaId}.`);
    return !error;
  }

  async activarAlertaEstreno(peliculaId: number): Promise<string> {
    const uid = this.auth.sesion()?.user.id;
    if (!uid) return 'Iniciá sesión para recibir alertas de estreno.';

    const perfil = this.auth.perfil();
    const alertas = new Set(perfil?.alertas_estreno ?? []);
    alertas.add(peliculaId);

    const { error } = await this.client
      .from('perfiles')
      .update({ alertas_estreno: Array.from(alertas) })
      .eq('id', uid);

    if (error) return error.message;
    await this.auth.cargarPerfil();
    return 'Alerta activada. Te avisaremos cuando entre en preventa.';
  }

  async enviarPropuesta(titulo: string, sinopsis: string, motivo: string): Promise<string> {
    const uid = this.auth.sesion()?.user.id;
    if (!uid) return 'Iniciá sesión para enviar una propuesta.';

    const { error } = await this.client.rpc('crear_propuesta', {
      p_titulo: titulo,
      p_sinopsis: sinopsis,
      p_motivo: motivo,
      p_usuario_id: uid
    });
    if (!error) await this.cargarDatosDesdeSupabase();
    return error?.message ?? 'Propuesta enviada. Gracias por tu sugerencia.';
  }

  async consultarDisponibilidadButacas(funcionId: number): Promise<{ totales: number; ocupadas: number; libres: number }> {
    const { count } = await this.client
      .from('reservas_butacas')
      .select('*', { count: 'exact', head: true })
      .eq('funcion_id', funcionId)
      .in('estado', ['reservada', 'ocupada', 'confirmada']);
    const totales = 532;
    const ocupadas = count ?? 0;
    return { totales, ocupadas, libres: Math.max(0, totales - ocupadas) };
  }

  async crearPelicula(titulo: string, sinopsis: string): Promise<boolean> {
    const { error } = await this.client.from('peliculas').insert({
      titulo,
      nombre: titulo,
      sinopsis,
      duracion_minutos: 120,
      imagen_url: '',
      clasificacion_edad: 0,
      visible_en_cartelera: false,
      estado: 'proximamente'
    });
    if (!error) await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CREAR_PELICULA', `Creó la película ${titulo} desde una propuesta.`);
    return !error;
  }

  async unirseListaEspera(funcionId: number, cantidad = 1): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('unirse_lista_espera', {
      p_funcion_id: funcionId,
      p_usuario_id: this.auth.sesion()?.user.id ?? null,
      p_usuario_email: this.auth.email() || null,
      p_cantidad: cantidad
    });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo unir a la lista de espera.' };
    await this.cargarDatosDesdeSupabase();
    return { exito: true, mensaje: resultado.mensaje ?? 'Te sumaste a la lista de espera.' };
  }

  async decidirPropuesta(id: number, aceptar: boolean): Promise<{ exito: boolean; mensaje: string; titulo?: string; sinopsis?: string }> {
    const { data, error } = await this.client.rpc('decidir_propuesta', { p_id: id, p_aceptar: aceptar });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo resolver la propuesta.' };
    await this.cargarDatosDesdeSupabase();
    return {
      exito: true,
      mensaje: resultado.mensaje ?? 'Propuesta actualizada.',
      titulo: resultado.titulo,
      sinopsis: resultado.sinopsis
    };
  }

  async crearRol(nombre: string, descripcion: string, permisos: { modulo: string; accion: string }[]): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('crear_rol', {
      p_nombre: nombre,
      p_descripcion: descripcion,
      p_permisos: permisos
    });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo guardar el rol.' };
    await this.cargarDatosDesdeSupabase();
    void this.registrarLog('CREAR_ROL', `Guardó el rol ${resultado.rol} con ${resultado.permisos} permisos.`);
    return { exito: true, mensaje: resultado.mensaje ?? 'Rol guardado.' };
  }

  async actualizarPermisosRol(rol: string, permisos: { modulo: string; accion: string }[]): Promise<{ exito: boolean; mensaje: string }> {
    const borrado = await this.client.from('rol_permisos').delete().eq('rol', rol);
    if (borrado.error) return { exito: false, mensaje: borrado.error.message };
    if (permisos.length > 0) {
      const insercion = await this.client.from('rol_permisos').insert(
        permisos.map(p => ({ rol, modulo: p.modulo, accion: p.accion, permitido: true }))
      );
      if (insercion.error) return { exito: false, mensaje: insercion.error.message };
    }
    await this.cargarDatosDesdeSupabase();
    void this.registrarLog('MODIFICAR_ROL', `Actualizó ${permisos.length} permisos del rol ${rol}.`);
    return { exito: true, mensaje: `Permisos de ${rol} actualizados.` };
  }

  async asignarRol(usuarioId: string, rol: string): Promise<{ exito: boolean; mensaje: string }> {
    const { data, error } = await this.client.rpc('asignar_rol', { p_usuario_id: usuarioId, p_rol: rol });
    if (error) return { exito: false, mensaje: error.message };
    const resultado: any = data;
    if (!resultado?.ok) return { exito: false, mensaje: resultado?.mensaje ?? 'No se pudo asignar el rol.' };
    await this.cargarDatosDesdeSupabase();
    return { exito: true, mensaje: resultado.mensaje ?? 'Rol asignado.' };
  }
}
