import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CineService } from '../../services/cine';
import { AuthService } from '../../services/auth';
import { Pelicula } from '../../models/pelicula';
import { Funcion } from '../../models/funcion';
import { Producto } from '../../models/producto';
import { MapaButacasComponent } from './mapa-butacas/mapa-butacas';

@Component({
  selector: 'app-compra',
  standalone: true,
  imports: [CommonModule, FormsModule, MapaButacasComponent, RouterLink],
  templateUrl: './compra.html',
  styleUrl: './compra.css'
})
export class CompraComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly cineService = inject(CineService);
  readonly auth = inject(AuthService);

  pelicula: Pelicula | undefined;
  funcionesDisponibles: Funcion[] = [];
  funcionSeleccionada: Funcion | null = null;

  butacasSeleccionadas: { id: string; fila: string; numero: number }[] = [];
  productosSeleccionados: { producto: Producto; cantidad: number }[] = [];
  combosSeleccionados: { combo: any; cantidad: number }[] = [];
  combosEspecialesDisponibles: any[] = [];

  codigoCupon = 'BIENVENIDA20';
  descuentoAplicado = 0;
  mensajeCupon = '';
  mensaje = '';
  butacasLibres: number | null = null;
  totalButacas = 532;
  cantidadEspera = 1;
  mensajeEspera = '';
  metodoPago = 'efectivo';
  procesando = false;
  compraFinalizada = false;
  codigoQrGenerado = '';
  ticketIdGenerado: number | null = null;

  usuarioLogueado: any = null;

  nuevaCalificacion = 5;
  nuevoComentario = '';
  resenas: Array<{ usuario: string; estrellas: number; comentario: string }> = [];

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.usuarioLogueado = this.auth.perfil();

    const peliculaId = Number(this.route.snapshot.paramMap.get('id'));
    await this.cineService.cargarFuncionesDesdeSupabase();
    await this.cineService.cargarDatosDesdeSupabase();

    this.pelicula = this.cineService.getPeliculas().find(p => p.id === peliculaId);

    if (this.pelicula) {
      this.funcionesDisponibles = this.cineService.getFunciones().filter(f => f.peliculaId === peliculaId);
      this.cargarResenas();
    }

    this.productosSeleccionados = this.cineService.getProductosCandy().map(p => ({ producto: p, cantidad: 0 }));
    this.combosEspecialesDisponibles = this.cineService.getCombosEspeciales();
    this.combosSeleccionados = this.combosEspecialesDisponibles.map(c => ({ combo: c, cantidad: 0 }));
  }

  onButacasChange(butacas: { id: string; fila: string; numero: number }[]): void {
    this.butacasSeleccionadas = butacas;
  }

  cargarResenas(): void {
    if (!this.pelicula) return;
    const { lista } = this.cineService.obtenerReseniasPorPelicula(this.pelicula.id);
    this.resenas = lista.map(r => ({
      usuario: r.usuarioNombre,
      estrellas: r.estrellas,
      comentario: r.comentario
    }));
  }

  async guardarResena(): Promise<void> {
    if (!this.nuevoComentario.trim() || !this.pelicula) return;

    this.mensaje = await this.cineService.agregarResenia({
      peliculaId: this.pelicula.id,
      usuarioNombre: this.auth.email() || 'Anónimo',
      estrellas: Number(this.nuevaCalificacion),
      comentario: this.nuevoComentario
    });

    this.cargarResenas();
    this.nuevoComentario = '';
    this.nuevaCalificacion = 5;
  }

  calcularEdad(fechaNacimientoStr: string): number {
    if (!fechaNacimientoStr) return 0;
    const [anio, mes, dia] = fechaNacimientoStr.split('-').map(Number);
    const hoy = new Date();
    let edad = hoy.getFullYear() - anio;
    const mesActual = hoy.getMonth() + 1;
    const diaActual = hoy.getDate();
    if (mesActual < mes || (mesActual === mes && diaActual < dia)) edad--;
    return edad;
  }

  async seleccionarFuncion(funcion: Funcion): Promise<void> {
    this.funcionSeleccionada = funcion;
    this.butacasSeleccionadas = [];
    this.mensajeEspera = '';
    const disponibilidad = await this.cineService.consultarDisponibilidadButacas(funcion.id);
    this.butacasLibres = disponibilidad.libres;
    this.totalButacas = disponibilidad.totales;
  }

  get funcionAgotada(): boolean {
    return this.butacasLibres !== null && this.butacasLibres <= 0;
  }

  async unirseListaEspera(): Promise<void> {
    if (!this.funcionSeleccionada) {
      this.mensajeEspera = 'Primero elegí una función.';
      return;
    }
    const res = await this.cineService.unirseListaEspera(this.funcionSeleccionada.id, this.cantidadEspera);
    this.mensajeEspera = res.mensaje;
  }

  modificarCantidadCandy(index: number, cambio: number): void {
    const nuevaCant = this.productosSeleccionados[index].cantidad + cambio;
    if (nuevaCant >= 0) this.productosSeleccionados[index].cantidad = nuevaCant;
  }

  modificarCantidadCombo(index: number, cambio: number): void {
    const nuevaCant = this.combosSeleccionados[index].cantidad + cambio;
    if (nuevaCant >= 0) this.combosSeleccionados[index].cantidad = nuevaCant;
  }

  aplicarCupon(): void {
    this.mensajeCupon = '';
    const cupon = this.cineService.getCupones().find(c => c.codigo.toUpperCase() === this.codigoCupon.trim().toUpperCase());

    if (!cupon) {
      this.mensajeCupon = 'Cupón no válido.';
      this.descuentoAplicado = 0;
      return;
    }

    if (cupon.soloMayores50) {
      const fechaNac = this.auth.perfil()?.fecha_nacimiento ?? '';
      const edad = this.calcularEdad(fechaNac);
      if (!fechaNac || edad < 50) {
        this.mensajeCupon = `Este cupón es exclusivo para mayores de 50 años. Tu edad: ${edad}.`;
        this.descuentoAplicado = 0;
        return;
      }
    }

    this.descuentoAplicado = cupon.porcentajeDescuento;
    this.mensajeCupon = `¡Cupón del ${cupon.porcentajeDescuento}% aplicado!`;
  }

  calcularSubtotal(): number {
    const precioBase = this.funcionSeleccionada?.precio ?? 0;
    const totalEntradas = this.butacasSeleccionadas.reduce((sum, butaca) => {
      const esVip = ['R', 'S', 'T'].includes(butaca.fila.toUpperCase());
      return sum + (esVip ? precioBase + 1500 : precioBase);
    }, 0);
    const totalCandy = this.productosSeleccionados.reduce((sum, item) => sum + item.producto.precio * item.cantidad, 0);
    const totalCombos = this.combosSeleccionados.reduce((sum, item) => sum + item.combo.precio * item.cantidad, 0);
    return totalEntradas + totalCandy + totalCombos;
  }

  calcularTotal(): number {
    const subtotal = this.calcularSubtotal();
    return subtotal - subtotal * (this.descuentoAplicado / 100);
  }

  async finalizarCompra(): Promise<void> {
    if (!this.funcionSeleccionada) {
      this.mensaje = 'Por favor seleccioná una función.';
      return;
    }
    if (this.butacasSeleccionadas.length === 0) {
      this.mensaje = 'Por favor seleccioná al menos una butaca.';
      return;
    }

    this.procesando = true;
    this.mensaje = '';

    const productos = [
      ...this.butacasSeleccionadas.map(b => `${b.fila}${b.numero}`),
      ...this.productosSeleccionados
        .filter(item => item.cantidad > 0)
        .map(item => `${item.cantidad}x ${item.producto.nombre}`),
      ...this.combosSeleccionados
        .filter(item => item.cantidad > 0)
        .map(item => `${item.cantidad}x ${item.combo.nombre}`)
    ];

    const resultado = await this.cineService.agregarTicket({
      codigoQr: '',
      usuarioEmail: this.auth.email() || 'anonimo@cine.com',
      peliculaNombre: this.pelicula?.nombre ?? 'Película',
      peliculaId: this.pelicula?.id,
      funcionId: this.funcionSeleccionada.id,
      frecuencia: `${(this.funcionSeleccionada.dias ?? []).join(', ')} - ${this.funcionSeleccionada.horaInicio}hs`,
      metodoPago: this.metodoPago,
      fechaHoraFuncion: new Date().toISOString(),
      productosCandy: productos,
      montoTotal: this.calcularTotal()
    });

    this.procesando = false;

    if (!resultado.exito) {
      this.mensaje = resultado.mensaje;
      return;
    }

    this.codigoQrGenerado = resultado.codigoQr ?? '';
    this.ticketIdGenerado = resultado.ticketId ?? null;
    this.compraFinalizada = true;
  }

  volverAHome(): void {
    void this.router.navigate(['/home']);
  }
}
