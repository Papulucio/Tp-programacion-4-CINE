import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SupabaseService } from '../../services/supabase';

type TipoButaca = 'estandar' | 'accesible' | 'vip';
type EstadoMapa = 'cargando' | 'listo' | 'vacio' | 'error';

interface CeldaMapa {
  id: number;
  numero: number;
  bloque: string;
  tipo: TipoButaca;
  ocupada: boolean;
}

interface FilaMapa {
  nombre: string;
  butacas: CeldaMapa[];
}

interface FuncionMapa {
  id: number;
  titulo: string;
  hora: string;
  dias: string;
  formato: string;
  idioma: string;
  precio: number;
}

interface SalaMapa {
  id: number;
  nombre: string;
  total: number;
  estandar: number;
  accesible: number;
  vip: number;
  ocupadas: number;
  columnas: number;
  filas: FilaMapa[];
  funciones: FuncionMapa[];
}

interface RespuestaConsulta {
  data: any[];
  error: { message: string } | null;
}

@Component({
  selector: 'app-mapa-cine',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './mapa-cine.html',
  styleUrl: './mapa-cine.css'
})
export class MapaCineComponent implements OnInit {
  private readonly supabaseService = inject(SupabaseService);

  readonly estado = signal<EstadoMapa>('cargando');
  readonly mensajeEstado = signal('');
  readonly aviso = signal('');
  readonly salas = signal<SalaMapa[]>([]);

  ngOnInit(): void {
    void this.cargarMapa();
  }

  get totalSalas(): number {
    return this.salas().length;
  }

  get totalButacas(): number {
    return this.salas().reduce((total, sala) => total + sala.total, 0);
  }

  get totalOcupadas(): number {
    return this.salas().reduce((total, sala) => total + sala.ocupadas, 0);
  }

  get totalFunciones(): number {
    return this.salas().reduce((total, sala) => total + sala.funciones.length, 0);
  }

  recargar(): void {
    void this.cargarMapa();
  }

  private async consultar(consulta: PromiseLike<any>): Promise<RespuestaConsulta> {
    try {
      const respuesta = await consulta;
      return { data: respuesta.data ?? [], error: respuesta.error ?? null };
    } catch {
      return { data: [], error: { message: 'Consulta no disponible' } };
    }
  }

  private normalizarTipo(tipo: unknown): TipoButaca {
    const valor = String(tipo ?? '').toLowerCase();
    return valor === 'accesible' || valor === 'vip' ? valor : 'estandar';
  }

  async cargarMapa(): Promise<void> {
    this.estado.set('cargando');
    this.mensajeEstado.set('');
    this.aviso.set('');

    try {
      const client = this.supabaseService.client;
      const [salasRes, butacasRes, funcionesRes, peliculasRes, reservasRes] = await Promise.all([
        this.consultar(client.from('salas').select('id, nombre, activa').eq('activa', true).order('id', { ascending: true })),
        this.consultar(client.from('butacas').select('id, sala_id, fila, numero, bloque, tipo, activa').eq('activa', true).order('sala_id', { ascending: true }).order('fila', { ascending: true }).order('numero', { ascending: true })),
        this.consultar(client.from('funciones').select('id, pelicula_id, sala_id, dias, hora_inicio, formato, idioma, precio, estado').eq('estado', 'activo').order('sala_id', { ascending: true }).order('hora_inicio', { ascending: true })),
        this.consultar(client.from('peliculas').select('id, titulo, nombre').order('id', { ascending: true })),
        this.consultar(client.from('reservas_butacas').select('funcion_id, butaca_id, fila, columna, estado, expira_en').in('estado', ['reservada', 'ocupada', 'confirmada']))
      ]);

      if (salasRes.error || butacasRes.error) {
        this.salas.set([]);
        this.estado.set('error');
        this.mensajeEstado.set('No se pudo consultar las salas y butacas en Supabase. Intentá nuevamente en unos instantes.');
        return;
      }

      if (!salasRes.data.length) {
        this.salas.set([]);
        this.estado.set('vacio');
        this.mensajeEstado.set('No hay salas activas para mostrar.');
        return;
      }

      if (!butacasRes.data.length) {
        this.salas.set([]);
        this.estado.set('vacio');
        this.mensajeEstado.set('Las salas están dadas de alta, pero no hay butacas activas registradas.');
        return;
      }

      const avisos: string[] = [];
      if (funcionesRes.error) avisos.push('funciones activas');
      if (peliculasRes.error) avisos.push('nombres de películas');
      if (reservasRes.error) avisos.push('ocupación de butacas');
      this.aviso.set(avisos.length ? `No se pudieron cargar ${avisos.join(', ')}. Se muestra la información disponible.` : '');

      const titulos = new Map<number, string>();
      for (const pelicula of peliculasRes.data) {
        titulos.set(Number(pelicula.id), String(pelicula.titulo ?? pelicula.nombre ?? `Película ${pelicula.id}`));
      }

      const butacaSala = new Map<number, number>();
      for (const butaca of butacasRes.data) {
        butacaSala.set(Number(butaca.id), Number(butaca.sala_id));
      }

      const funcionesPorSala = new Map<number, FuncionMapa[]>();
      const funcionSala = new Map<number, number>();
      for (const funcion of funcionesRes.data) {
        const salaId = Number(funcion.sala_id);
        const id = Number(funcion.id);
        funcionSala.set(id, salaId);
        const lista = funcionesPorSala.get(salaId) ?? [];
        lista.push({
          id,
          titulo: titulos.get(Number(funcion.pelicula_id)) ?? `Película ${funcion.pelicula_id}`,
          hora: String(funcion.hora_inicio ?? '').slice(0, 5),
          dias: Array.isArray(funcion.dias) ? funcion.dias.join(', ') : '',
          formato: String(funcion.formato ?? '2D'),
          idioma: String(funcion.idioma ?? 'Castellano'),
          precio: Number(funcion.precio ?? 0)
        });
        funcionesPorSala.set(salaId, lista);
      }

      const ahora = Date.now();
      const ocupadasPorSala = new Map<number, Set<string>>();
      for (const reserva of reservasRes.data) {
        const estadoReserva = String(reserva.estado ?? '');
        if (!['reservada', 'ocupada', 'confirmada'].includes(estadoReserva)) continue;
        if (estadoReserva === 'reservada' && reserva.expira_en && new Date(reserva.expira_en).getTime() < ahora) continue;

        const salaId = Number(reserva.butaca_id ? butacaSala.get(Number(reserva.butaca_id)) : funcionSala.get(Number(reserva.funcion_id)));
        const fila = String(reserva.fila ?? '');
        const numero = Number(reserva.columna);
        if (!salaId || !fila || !Number.isFinite(numero)) continue;

        const conjunto = ocupadasPorSala.get(salaId) ?? new Set<string>();
        conjunto.add(`${fila}-${numero}`);
        ocupadasPorSala.set(salaId, conjunto);
      }

      const mapaSalas: SalaMapa[] = [];
      for (const sala of salasRes.data) {
        const id = Number(sala.id);
        const butacasSala = butacasRes.data.filter(butaca => Number(butaca.sala_id) === id);
        const ocupadas = ocupadasPorSala.get(id) ?? new Set<string>();
        const filasPorNombre = new Map<string, CeldaMapa[]>();
        let estandar = 0;
        let accesible = 0;
        let vip = 0;

        for (const butaca of butacasSala) {
          const tipo = this.normalizarTipo(butaca.tipo);
          if (tipo === 'accesible') accesible++;
          else if (tipo === 'vip') vip++;
          else estandar++;

          const fila = String(butaca.fila ?? '?');
          const numero = Number(butaca.numero);
          const celda: CeldaMapa = {
            id: Number(butaca.id),
            numero,
            bloque: String(butaca.bloque ?? ''),
            tipo,
            ocupada: ocupadas.has(`${fila}-${numero}`)
          };
          const lista = filasPorNombre.get(fila) ?? [];
          lista.push(celda);
          filasPorNombre.set(fila, lista);
        }

        const filas: FilaMapa[] = Array.from(filasPorNombre.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([nombre, butacas]) => ({ nombre, butacas: [...butacas].sort((a, b) => a.numero - b.numero) }));

        mapaSalas.push({
          id,
          nombre: String(sala.nombre ?? `Sala ${id}`),
          total: butacasSala.length,
          estandar,
          accesible,
          vip,
          ocupadas: butacasSala.filter(butaca => ocupadas.has(`${butaca.fila}-${Number(butaca.numero)}`)).length,
          columnas: filas.reduce((max, fila) => Math.max(max, fila.butacas.length), 1),
          filas,
          funciones: funcionesPorSala.get(id) ?? []
        });
      }

      this.salas.set(mapaSalas);
      this.estado.set('listo');
    } catch {
      this.salas.set([]);
      this.estado.set('error');
      this.mensajeEstado.set('No se pudo cargar el mapa del cine. Revisá la conexión e intentá nuevamente.');
    }
  }
}
