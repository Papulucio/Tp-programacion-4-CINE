import { Component, OnInit, OnDestroy, OnChanges, SimpleChanges, Input, signal, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SupabaseService } from '../../../services/supabase';
import { AuthService } from '../../../services/auth';
import { RealtimeChannel } from '@supabase/supabase-js';

export interface Pelicula {
  id: number;
  titulo: string;
  clasificacion_edad: number;
}

@Component({
  selector: 'app-mapa-butacas',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './mapa-butacas.html',
  styleUrls: ['./mapa-butacas.css']
})
export class MapaButacasComponent implements OnInit, OnDestroy, OnChanges {
  @Input() funcionId = 1;
  @Input() peliculaId = 1;
  @Input() tituloPelicula = 'Película';
  @Input() clasificacionEdad = 0;

  usuarioFechaNacimiento: string | null = null;
  peliculaActual: Pelicula = { id: 1, titulo: 'Película', clasificacion_edad: 0 };

  readonly filas = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];

  readonly butacasOcupadas = signal<string[]>([]);
  readonly butacasSeleccionadas = signal<{ id: string; fila: string; numero: number }[]>([]);

  readonly butacasChange = output<{ id: string; fila: string; numero: number }[]>();

  private canalRealtime?: RealtimeChannel;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly auth: AuthService
  ) {}

  ngOnInit(): void {
    this.cargarUsuarioLogueado();
    void this.cargarButacasOcupadas();
    this.suscribirATiempoReal();
  }

  ngOnChanges(cambios: SimpleChanges): void {
    if (cambios['funcionId'] && !cambios['funcionId'].firstChange) {
      void this.cargarButacasOcupadas();
      this.suscribirATiempoReal();
    }
    if (cambios['clasificacionEdad'] || cambios['tituloPelicula'] || cambios['peliculaId']) {
      this.peliculaActual = {
        id: this.peliculaId,
        titulo: this.tituloPelicula,
        clasificacion_edad: this.clasificacionEdad
      };
    }
  }

  cargarUsuarioLogueado(): void {
    this.usuarioFechaNacimiento = this.auth.perfil()?.fecha_nacimiento ?? null;
  }

  get esAptoParaEdad(): boolean {
    if (this.clasificacionEdad === 0) return true;
    if (!this.usuarioFechaNacimiento) return false;

    const [anio, mes, dia] = this.usuarioFechaNacimiento.split('-').map(Number);
    const hoy = new Date();
    let edad = hoy.getFullYear() - anio;
    const mesActual = hoy.getMonth() + 1;
    const diaActual = hoy.getDate();
    if (mesActual < mes || (mesActual === mes && diaActual < dia)) edad--;
    return edad >= this.clasificacionEdad;
  }

  esFilaVIP(fila: string): boolean {
    return ['R', 'S', 'T'].includes(fila);
  }

  esFilaDiscapacidad(fila: string): boolean {
    return ['J', 'K'].includes(fila);
  }

  obtenerColumnasPorFila(fila: string) {
    if (this.esFilaDiscapacidad(fila)) {
      return { colIzquierda: [1, 2], colCentro: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], colDerecha: [13, 14] };
    }
    return {
      colIzquierda: [1, 2, 3, 4],
      colCentro: Array.from({ length: 20 }, (_, i) => i + 5),
      colDerecha: Array.from({ length: 4 }, (_, i) => i + 25)
    };
  }

  async cargarButacasOcupadas(): Promise<void> {
    const { data, error } = await this.supabaseService.client
      .from('reservas_butacas')
      .select('fila, columna, estado, expira_en')
      .eq('funcion_id', this.funcionId)
      .in('estado', ['reservada', 'ocupada', 'confirmada']);

    if (error || !data) return;

    const ahora = Date.now();
    const ocupadas = data.filter((b: any) => {
      if (b.estado === 'reservada' && b.expira_en && new Date(b.expira_en).getTime() < ahora) return false;
      return true;
    });

    this.butacasOcupadas.set(ocupadas.map((b: any) => `${b.fila}-${b.columna}`));
  }

  suscribirATiempoReal(): void {
    if (this.canalRealtime) {
      void this.supabaseService.client.removeChannel(this.canalRealtime);
    }

    this.canalRealtime = this.supabaseService.client
      .channel(`butacas_funcion_${this.funcionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'reservas_butacas',
          filter: `funcion_id=eq.${this.funcionId}`
        },
        () => void this.cargarButacasOcupadas()
      )
      .subscribe();
  }

  async seleccionarButaca(fila: string, columna: number): Promise<void> {
    const key = `${fila}-${columna}`;
    if (this.butacasOcupadas().includes(key)) return;

    if (!this.esAptoParaEdad) {
      alert(`Atención: ${this.tituloPelicula} es para mayores de ${this.clasificacionEdad} años. Ingresá con un perfil que acredite la edad.`);
      return;
    }

    const seleccionActual = [...this.butacasSeleccionadas()];
    const index = seleccionActual.findIndex(b => b.id === key);
    if (index > -1) {
      seleccionActual.splice(index, 1);
    } else {
      seleccionActual.push({ id: key, fila, numero: columna });
    }

    this.butacasSeleccionadas.set(seleccionActual);
    this.butacasChange.emit(seleccionActual);
  }

  isSeleccionada(fila: string, columna: number): boolean {
    return this.butacasSeleccionadas().some(b => b.id === `${fila}-${columna}`);
  }

  ngOnDestroy(): void {
    if (this.canalRealtime) {
      void this.supabaseService.client.removeChannel(this.canalRealtime);
    }
  }
}
