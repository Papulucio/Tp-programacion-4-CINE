import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import * as QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { SupabaseService } from '../../services/supabase';

interface TicketDetalle {
  id: number;
  codigo_qr: string;
  usuario_email: string;
  pelicula_id: number;
  fecha_funcion: string | null;
  monto_total: number;
  estado: string;
  metodo_pago: string | null;
  datos: Record<string, unknown>;
}

@Component({
  selector: 'app-ticket',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ticket.html',
  styleUrl: './ticket.css'
})
export class TicketComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly client = inject(SupabaseService).client;

  readonly cargando = signal(true);
  readonly error = signal('');
  readonly ticket = signal<TicketDetalle | null>(null);
  readonly qrUrl = signal('');

  async ngOnInit(): Promise<void> {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    const { data, error } = await this.client
      .from('tickets')
      .select('id, codigo_qr, usuario_email, pelicula_id, fecha_funcion, monto_total, estado, metodo_pago, datos')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      this.error.set(error?.message ?? 'Entrada no encontrada.');
      this.cargando.set(false);
      return;
    }

    this.ticket.set(data as TicketDetalle);
    const url = `${window.location.origin}/ticket/${data.id}`;
    this.qrUrl.set(await QRCode.toDataURL(url, { width: 260 }));
    this.cargando.set(false);
  }

  async descargarPdf(): Promise<void> {
    const ticket = this.ticket();
    if (!ticket) return;

    const doc = new jsPDF();
    doc.setFontSize(22);
    doc.text('CineApp - Entrada Digital', 20, 25);
    doc.setFontSize(13);
    doc.text(`Ticket #${ticket.id}`, 20, 42);
    doc.text(`Película ID: ${ticket.pelicula_id}`, 20, 52);
    doc.text(`Función: ${ticket.fecha_funcion ?? 'Sin fecha'}`, 20, 62);
    doc.text(`Estado: ${ticket.estado}`, 20, 72);
    doc.text(`Total: $${ticket.monto_total}`, 20, 82);
    doc.text(`QR: ${ticket.codigo_qr}`, 20, 92);
    if (this.qrUrl()) doc.addImage(this.qrUrl(), 'PNG', 20, 105, 60, 60);
    doc.save(`Entrada_${ticket.codigo_qr}.pdf`);
  }
}
