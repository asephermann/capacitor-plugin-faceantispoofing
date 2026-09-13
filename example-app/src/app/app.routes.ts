import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      { path: 'run', loadComponent: () => import('./run/run.page').then((m) => m.RunPage) },
      { path: 'history', loadComponent: () => import('./history/history.page').then((m) => m.HistoryPage) },
      { path: 'history/:id', loadComponent: () => import('./detail/detail.page').then((m) => m.DetailPage) },
      { path: '', redirectTo: 'run', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'run' },
];
