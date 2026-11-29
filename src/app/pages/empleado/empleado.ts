import { Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CineService } from '../../services/cine';
import { AuthService } from '../../services/auth';

interface ResultadoBarcode {
  rawValue: string;
}

interface DetectorCodigos {
  detect(fuente: CanvasImageSource): Promise<ResultadoBarcode[]>;
}

interface ConstructorDetectorCodigos {
  new (opciones?: { formats?: string[] }): DetectorCodigos;
  getSupportedFormats?: () => Promise<string[]>;
}

@Component({
  selector: 'app-empleado',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './empleado.html',
  styleUrl: './empleado.css'
})
export class EmpleadoComponent implements OnDestroy {
  readonly cineService = inject(CineService);
  readonly auth = inject(AuthService);

  @ViewChild('videoQR') videoQR?: ElementRef<HTMLVideoElement>;

  codigoIngresado = '';
  tipoValidacion: 'entrada' | 'candy' = 'entrada';
  resultadoMensaje = '';
  esExito = false;
  procesando = false;
  escaneando = false;
  iniciando = false;
  estadoEscanner = 'Escáner detenido.';
  errorEscaneo = '';

  private stream: MediaStream | null = null;
  private detector: DetectorCodigos | null = null;
  private frameId: number | null = null;
  private ultimoCodigo = '';
  private ultimaDeteccion = 0;

  get empleadoEmail(): string {
    return this.auth.email();
  }

  async procesarCodigo(): Promise<void> {
    if (!this.codigoIngresado.trim()) {
      this.resultadoMensaje = 'Ingrese o escanee un código válido.';
      this.esExito = false;
      return;
    }

    this.procesando = true;
    try {
      const resp = await this.cineService.validarCodigoQr(this.codigoIngresado, this.tipoValidacion);
      this.resultadoMensaje = resp.mensaje;
      this.esExito = resp.exito;
      if (resp.exito) this.codigoIngresado = '';
    } catch (error) {
      this.resultadoMensaje = this.formatearError(error, 'No se pudo validar el código.');
      this.esExito = false;
    } finally {
      this.procesando = false;
    }
  }

  async iniciarEscaneo(): Promise<void> {
    if (this.escaneando || this.iniciando) return;

    this.errorEscaneo = '';
    const constructorDetector = (window as Window & { BarcodeDetector?: ConstructorDetectorCodigos }).BarcodeDetector;
    if (!constructorDetector) {
      this.estadoEscanner = 'BarcodeDetector no disponible.';
      this.errorEscaneo = 'Este navegador no admite BarcodeDetector. Probá con Chrome o Edge y usá el campo manual como alternativa.';
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.estadoEscanner = 'Cámara no disponible.';
      this.errorEscaneo = 'La cámara requiere HTTPS o localhost. Usá el campo manual como alternativa.';
      return;
    }

    this.iniciando = true;
    this.estadoEscanner = 'Solicitando acceso a la cámara...';
    try {
      const formatos = typeof constructorDetector.getSupportedFormats === 'function'
        ? await constructorDetector.getSupportedFormats()
        : null;
      if (formatos && !formatos.includes('qr_code')) {
        throw new Error('El navegador no admite el formato qr_code.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      this.stream = stream;

      const video = this.videoQR?.nativeElement;
      if (!video) throw new Error('No se encontró el elemento de video.');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      this.detector = new constructorDetector({ formats: ['qr_code'] });
      this.escaneando = true;
      this.ultimoCodigo = '';
      this.ultimaDeteccion = 0;
      this.estadoEscanner = 'Escáner activo. Apunte al código QR.';
      void this.cicloEscaneo();
    } catch (error) {
      this.detenerEscaneo();
      this.errorEscaneo = `${this.formatearError(error, 'No se pudo iniciar el escáner.')} Revisá los permisos de cámara y que la página esté en HTTPS o localhost.`;
      this.estadoEscanner = 'No se pudo iniciar el escáner.';
    } finally {
      this.iniciando = false;
    }
  }

  detenerEscaneo(): void {
    this.escaneando = false;
    if (this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    if (this.videoQR?.nativeElement) this.videoQR.nativeElement.srcObject = null;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.detector = null;
    this.estadoEscanner = 'Escáner detenido.';
  }

  ngOnDestroy(): void {
    this.detenerEscaneo();
  }

  private async cicloEscaneo(): Promise<void> {
    if (!this.escaneando || !this.detector || !this.videoQR?.nativeElement) return;

    const video = this.videoQR.nativeElement;
    try {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const resultados = await this.detector.detect(video);
        const valor = resultados.find(resultado => resultado.rawValue?.trim())?.rawValue.trim() ?? '';
        if (valor && !this.procesando) await this.procesarCodigoDetectado(valor);
      }
    } catch (error) {
      this.errorEscaneo = this.formatearError(error, 'Error al leer el código QR.');
      this.detenerEscaneo();
      this.estadoEscanner = 'Escáner detenido por un error.';
      return;
    }

    if (!this.escaneando) return;
    this.frameId = window.requestAnimationFrame(() => void this.cicloEscaneo());
  }

  private async procesarCodigoDetectado(valor: string): Promise<void> {
    const codigo = await this.extraerCodigoQr(valor);
    if (!codigo || !this.escaneando) return;

    const ahora = Date.now();
    if (codigo === this.ultimoCodigo && ahora - this.ultimaDeteccion < 3000) return;

    this.ultimoCodigo = codigo;
    this.ultimaDeteccion = ahora;
    this.codigoIngresado = codigo;
    this.estadoEscanner = `Código detectado: ${codigo}. Validando...`;
    await this.procesarCodigo();
    if (this.escaneando) this.estadoEscanner = 'Escáner activo. Apunte al código QR.';
  }

  private async extraerCodigoQr(valor: string): Promise<string> {
    const texto = valor.trim();
    if (!texto) return '';

    let url: URL | null = null;
    try {
      url = new URL(texto, window.location.origin);
    } catch {
      url = null;
    }

    if (url) {
      for (const clave of ['codigo', 'código', 'codigoQr', 'qr', 'code']) {
        const parametro = url.searchParams.get(clave)?.trim();
        if (parametro) return parametro;
      }

      const segmentos = url.pathname.split('/').filter(Boolean);
      const indiceTicket = segmentos.findIndex(segmento => segmento.toLowerCase() === 'ticket');
      if (indiceTicket >= 0 && segmentos[indiceTicket + 1]) {
        return await this.resolverTicket(segmentos[indiceTicket + 1]);
      }
    }

    const coincideTicket = texto.match(/\/ticket\/([^/?#]+)/i);
    if (coincideTicket?.[1]) return await this.resolverTicket(coincideTicket[1]);

    const coincideParametro = texto.match(/[?&](?:codigo|código|codigoQr|qr|code)=([^&#]+)/i);
    if (coincideParametro?.[1]) {
      try {
        return decodeURIComponent(coincideParametro[1].replace(/\+/g, ' ')).trim();
      } catch {
        return coincideParametro[1].trim();
      }
    }

    return texto;
  }

  private async resolverTicket(id: string): Promise<string> {
    const buscar = () => this.cineService.getTickets().find(ticket => String(ticket.id) === id);
    let ticket = buscar();
    if (!ticket) {
      await this.cineService.cargarDatosDesdeSupabase();
      ticket = buscar();
    }
    return ticket?.codigoQr?.trim() || id;
  }

  private formatearError(error: unknown, contexto: string): string {
    if (error instanceof Error) return `${contexto} ${error.name}: ${error.message}`;
    return `${contexto} ${String(error)}`;
  }
}
