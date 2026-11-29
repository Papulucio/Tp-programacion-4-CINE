import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CineService } from '../../services/cine';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-empleado',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './empleado.html'
})
export class EmpleadoComponent {
  readonly cineService = inject(CineService);
  readonly auth = inject(AuthService);

  codigoIngresado = '';
  tipoValidacion: 'entrada' | 'candy' = 'entrada';
  resultadoMensaje = '';
  esExito = false;
  procesando = false;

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
    const resp = await this.cineService.validarCodigoQr(this.codigoIngresado, this.tipoValidacion);
    this.procesando = false;

    this.resultadoMensaje = resp.mensaje;
    this.esExito = resp.exito;
    if (resp.exito) this.codigoIngresado = '';
  }
}
