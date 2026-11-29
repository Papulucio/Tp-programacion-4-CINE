import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import jsPDF from 'jspdf';
import * as QRCode from 'qrcode';
import { CineService, Ticket } from '../../services/cine';
import { AuthService } from '../../services/auth';
import { PushService } from '../../services/push';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class PerfilComponent implements OnInit {
  readonly cineService = inject(CineService);
  readonly auth = inject(AuthService);
  private readonly push = inject(PushService);

  mensaje = '';

  ngOnInit(): void {
    void this.cineService.cargarDatosDesdeSupabase();
  }

  get usuarioEmail(): string {
    return this.auth.email();
  }

  get puntos(): number { return this.cineService.getPuntosUsuario(); }
  get credito(): number { return this.cineService.getCreditoUsuario(); }
  get recompensas() { return this.cineService.getRecompensas(); }
  get historial() { return this.cineService.getHistorialCanjes(); }
  get notificaciones() { return this.cineService.getNotificaciones(); }
  get listasEspera() { return this.cineService.getMisListasEspera(); }

  get misTickets(): Ticket[] {
    return this.cineService.getTickets().filter(t => t.usuarioEmail === this.usuarioEmail);
  }

  get misPeliculas(): string[] {
    return Array.from(new Set(this.misTickets.map(t => t.peliculaNombre)));
  }

  async activarNotificaciones(): Promise<void> {
    this.mensaje = await this.push.activar();
  }

  async canjear(recompensaId: number): Promise<void> {
    const res = await this.cineService.canjearRecompensa(recompensaId);
    this.mensaje = res.mensaje;
  }

  async cancelarReserva(ticketId: number): Promise<void> {
    const ticket = this.misTickets.find(t => t.id === ticketId);
    if (!ticket) {
      this.mensaje = 'No se encontró el ticket seleccionado.';
      return;
    }

    const horaFuncion = new Date(ticket.fechaHoraFuncion).getTime();
    if ((horaFuncion - Date.now()) / 3_600_000 < 2) {
      this.mensaje = 'No es posible cancelar: falta menos de 2 horas para la función.';
      return;
    }

    const res = await this.cineService.cancelarReserva(ticketId, this.usuarioEmail);
    this.mensaje = res.mensaje;
  }

  async descargarPDF(ticket: Ticket): Promise<void> {
    const doc = new jsPDF();
    const codigoEntrada = ticket.codigoQr || `CINE-${ticket.id}`;
    const qrDataUrl = await QRCode.toDataURL(`${window.location.origin}/ticket/${ticket.id}`, { width: 150 });

    doc.setFontSize(22);
    doc.text('CineApp - Entrada Digital', 20, 25);
    doc.setFontSize(14);
    doc.text(`Película: ${ticket.peliculaNombre}`, 20, 45);
    doc.text(`Función: ${ticket.frecuencia}`, 20, 55);
    doc.text(`Monto Pagado: $${ticket.montoTotal}`, 20, 65);
    doc.text(`Código: ${codigoEntrada}`, 20, 75);
    doc.addImage(qrDataUrl, 'PNG', 20, 85, 60, 60);
    doc.save(`Entrada_${codigoEntrada}.pdf`);
  }
}
