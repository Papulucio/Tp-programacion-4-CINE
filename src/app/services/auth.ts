import { Injectable, computed, inject, signal } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase';

export interface PerfilAuth {
  id: string;
  email: string | null;
  nombre: string | null;
  apellido: string | null;
  fecha_nacimiento: string | null;
  rol: string;
  tiene_cupon_primera_compra: boolean;
  alertas_estreno: number[] | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = inject(SupabaseService).client;

  private readonly sesionSignal = signal<Session | null>(null);
  private readonly perfilSignal = signal<PerfilAuth | null>(null);

  readonly sesion = this.sesionSignal.asReadonly();
  readonly perfil = this.perfilSignal.asReadonly();
  readonly rol = computed(() => this.perfilSignal()?.rol ?? null);
  readonly autenticado = computed(() => this.sesionSignal() !== null);
  readonly email = computed(() => this.perfilSignal()?.email ?? this.sesionSignal()?.user.email ?? '');

  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.inicializar();

    this.client.auth.onAuthStateChange((_evento, sesion) => {
      this.sesionSignal.set(sesion);
      void this.cargarPerfil();
    });
  }

  private async inicializar(): Promise<void> {
    const { data } = await this.client.auth.getSession();
    this.sesionSignal.set(data.session);
    await this.cargarPerfil();
  }

  async cargarPerfil(): Promise<PerfilAuth | null> {
    const user = this.sesionSignal()?.user;
    if (!user) {
      this.perfilSignal.set(null);
      return null;
    }

    const { data, error } = await this.client
      .from('perfiles')
      .select('id, email, nombre, apellido, fecha_nacimiento, rol, tiene_cupon_primera_compra, alertas_estreno')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      console.error('Error al cargar perfil:', error);
      return null;
    }

    this.perfilSignal.set((data as PerfilAuth | null) ?? null);
    return this.perfilSignal();
  }

  async login(email: string, password: string): Promise<string | null> {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    this.sesionSignal.set((await this.client.auth.getSession()).data.session);
    await this.cargarPerfil();
    return null;
  }

  async registrar(datos: {
    email: string;
    password: string;
    nombre: string;
    apellido: string;
    fechaNacimiento: string;
    tipoSangre: string;
    colorOjos: string;
    diasVacaciones: number;
  }): Promise<string | null> {
    const { error } = await this.client.auth.signUp({
      email: datos.email,
      password: datos.password,
      options: {
        data: {
          nombre: datos.nombre,
          apellido: datos.apellido,
          rol: 'cliente',
          fecha_nacimiento: datos.fechaNacimiento,
          tipo_sangre: datos.tipoSangre,
          color_ojos: datos.colorOjos,
          dias_vacaciones: datos.diasVacaciones
        }
      }
    });
    return error?.message ?? null;
  }

  async logout(): Promise<void> {
    await this.client.auth.signOut();
    this.sesionSignal.set(null);
    this.perfilSignal.set(null);
  }

  tieneRol(...roles: string[]): boolean {
    const rol = this.rol();
    return rol !== null && roles.includes(rol);
  }

  async tienePermiso(modulo: string, accion = 'ver'): Promise<boolean> {
    const { data, error } = await this.client.rpc('tiene_permiso', { p_modulo: modulo, p_accion: accion });
    return !error && data === true;
  }
}
