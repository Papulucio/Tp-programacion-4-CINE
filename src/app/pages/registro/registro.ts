import { Component, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-registro',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './registro.html',
  styleUrl: './registro.css'
})
export class RegistroComponent {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  error = '';
  cargando = false;

  readonly tiposSangre = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos = ['Marrón', 'Azul', 'Verde', 'Miel', 'Negro'];

  readonly registroForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    nombre: ['', [Validators.required]],
    apellido: ['', [Validators.required]],
    fechaNacimiento: ['', [Validators.required]],
    tipoSangre: ['', [Validators.required]],
    colorOjos: ['', [Validators.required]],
    diasVacaciones: [0, [Validators.required, Validators.min(0)]]
  });

  async registrarUsuario(): Promise<void> {
    if (this.registroForm.invalid) {
      this.registroForm.markAllAsTouched();
      return;
    }

    this.cargando = true;
    this.error = '';
    const valor = this.registroForm.value;
    const error = await this.auth.registrar({
      email: valor.email,
      password: valor.password,
      nombre: valor.nombre,
      apellido: valor.apellido,
      fechaNacimiento: valor.fechaNacimiento,
      tipoSangre: valor.tipoSangre,
      colorOjos: valor.colorOjos,
      diasVacaciones: Number(valor.diasVacaciones)
    });
    this.cargando = false;

    if (error) {
      this.error = error;
      return;
    }

    alert('¡Registro exitoso! Revisá tu correo si es necesario confirmar la cuenta. Ya tenés un cupón de bienvenida del 20%.');
    await this.router.navigate(['/home']);
  }
}
