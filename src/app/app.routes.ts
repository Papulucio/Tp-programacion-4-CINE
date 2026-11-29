import { Routes } from '@angular/router';
import { authGuard, rolGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  {
    path: 'home',
    title: 'CineApp | Cartelera',
    loadComponent: () => import('./pages/home/home').then(m => m.HomeComponent)
  },
  {
    path: 'mapa-cine',
    title: 'CineApp | Mapa del cine',
    loadComponent: () => import('./pages/mapa-cine/mapa-cine').then(m => m.MapaCineComponent)
  },
  {
    path: 'login',
    title: 'CineApp | Ingresar',
    loadComponent: () => import('./pages/login/login').then(m => m.LoginComponent)
  },
  {
    path: 'registro',
    title: 'CineApp | Registro',
    loadComponent: () => import('./pages/registro/registro').then(m => m.RegistroComponent)
  },
  {
    path: 'admin',
    title: 'CineApp | Administración',
    canActivate: [authGuard, rolGuard('admin')],
    loadComponent: () => import('./pages/admin/admin').then(m => m.AdminComponent)
  },
  {
    path: 'empleado',
    title: 'CineApp | Boletería',
    canActivate: [authGuard, rolGuard('empleado', 'admin')],
    loadComponent: () => import('./pages/empleado/empleado').then(m => m.EmpleadoComponent)
  },
  {
    path: 'perfil',
    title: 'CineApp | Mi perfil',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/perfil/perfil').then(m => m.PerfilComponent)
  },
  {
    path: 'compra/:id',
    loadComponent: () => import('./pages/compra/compra').then(m => m.CompraComponent)
  },
  {
    path: 'ticket/:id',
    title: 'CineApp | Entrada',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/ticket/ticket').then(m => m.TicketComponent)
  },
  { path: '**', redirectTo: 'home' }
];
