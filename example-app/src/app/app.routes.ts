import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      { path: 'plans', loadComponent: () => import('./plans/plans.page').then((m) => m.PlansPage) },
      { path: 'plans/:planId', loadComponent: () => import('./plans/plan-run.page').then((m) => m.PlanRunPage) },
      { path: 'history', loadComponent: () => import('./history/history.page').then((m) => m.HistoryPage) },
      { path: 'history/:id', loadComponent: () => import('./detail/detail.page').then((m) => m.DetailPage) },
      { path: '', redirectTo: 'plans', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'plans' },
];
