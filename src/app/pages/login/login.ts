import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  error = '';
  cargando = false;

  readonly demo = [
    { rol: 'Admin', email: 'admin@cine.com', password: 'admin123' },
    { rol: 'Empleado', email: 'empleado@cine.com', password: 'empleado123' },
    { rol: 'Cliente', email: 'cliente@cine.com', password: 'cliente123' },
    { rol: 'Analista', email: 'analista@cine.com', password: 'analista123' }
  ];

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  async ingresar(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.cargando = true;
    this.error = '';
    const email = this.form.controls.email.value;
    const password = this.form.controls.password.value;
    const error = await this.auth.login(email!, password!);
    this.cargando = false;

    if (error) {
      this.error = error;
      return;
    }

    const rol = this.auth.rol();
    this.router.navigate([rol === 'admin' ? '/admin' : rol === 'empleado' ? '/empleado' : '/perfil']);
  }

  usarDemo(email: string, password: string): void {
    this.form.setValue({ email, password });
    void this.ingresar();
  }
}
