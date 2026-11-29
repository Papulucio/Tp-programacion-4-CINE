import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { CineService } from '../../services/cine';
import { Pelicula } from '../../models/pelicula';
import { RouterLink } from '@angular/router';
import { PushService } from '../../services/push';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class HomeComponent implements OnInit {
  readonly cineService = inject(CineService);
  private readonly push = inject(PushService);

  busquedaTexto = '';
  generoSeleccionado = '';
  generosDisponibles: string[] = [];
  mensaje = '';

  ngOnInit(): void {
    this.generosDisponibles = this.cineService.obtenerGeneros();
  }

  get peliculasFiltradas(): Pelicula[] {
    return this.cineService.getPeliculasEnCartelera().filter(p => {
      const coincideNombre = p.nombre.toLowerCase().includes(this.busquedaTexto.toLowerCase());
      const coincideGenero = this.generoSeleccionado === '' || p.generos.includes(this.generoSeleccionado);
      return coincideNombre && coincideGenero;
    });
  }

  get peliculasProximas(): Pelicula[] {
    return this.cineService.getPeliculasProximas();
  }

  get peliculasEnPreventa(): Pelicula[] {
    return this.cineService.getPeliculasEnPreventa();
  }

  async activarAlerta(pelicula: Pelicula): Promise<void> {
    this.mensaje = await this.cineService.activarAlertaEstreno(pelicula.id);
  }

  async activarNotificaciones(): Promise<void> {
    this.mensaje = await this.push.activar();
  }

  async proponerPelicula(): Promise<void> {
    const titulo = prompt('Título de la película que querés proponer:');
    if (!titulo?.trim()) return;

    const sinopsis = prompt('Sinopsis breve:') ?? '';
    const motivo = prompt('¿Por qué te gustaría verla?') ?? '';
    this.mensaje = await this.cineService.enviarPropuesta(titulo.trim(), sinopsis.trim(), motivo.trim());
  }

  obtenerDetallesResenia(peliculaId: number) {
    return this.cineService.obtenerReseniasPorPelicula(peliculaId);
  }
}
