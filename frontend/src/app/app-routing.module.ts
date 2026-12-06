import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';

const routes: Routes = [
  { path: '', redirectTo: 'mirror', pathMatch: 'full' },
  { path: 'mirror', loadChildren: () => import('./pages/try-on/try-on.module').then(m => m.TryOnModule) },
  { path: '**', redirectTo: 'mirror', pathMatch: 'full' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
