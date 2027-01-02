import { Routes } from '@angular/router';
import { TabsPage } from './shell/tabs.page';
import { authGuard } from './auth/application/auth.guard';
import { submitInProgressGuard } from './submission/presentation/submit/submit-in-progress.guard';

export const routes: Routes = [
  {
    path: 'tabs',
    component: TabsPage,
    children: [
      {
        path: 'catalog',
        loadComponent: () =>
          import('./graffiti/presentation/graffiti-page/graffiti.page').then((m) => m.GraffitiPage),
      },
      {
        path: 'categories',
        loadComponent: () =>
          import('./catalog/presentation/categories/categories.page').then((m) => m.CategoriesPage),
      },
      {
        path: 'category',
        loadChildren: () =>
          import('./category/category.routes').then((m) => m.categoryRoutes),
      },
      {
        path: 'artist/:id',
        loadComponent: () =>
          import('./artists/presentation/artist-collection/artist-collection.page')
            .then((m) => m.ArtistCollectionPage),
      },
      {
        path: 'submit',
        canActivate: [authGuard],
        canDeactivate: [submitInProgressGuard],
        loadComponent: () =>
          import('./submission/presentation/submit/submit.page').then((m) => m.SubmitPage),
      },
      {
        path: 'profile',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./auth/presentation/profile/profile.page').then((m) => m.ProfilePage),
      },
      // The notice sits in the stack of each page that links to it: a tab of its
      // own would have nothing to go back to, and the draft would be left behind.
      ...['submit/privacy', 'profile/privacy'].map((path) => ({
        path,
        loadComponent: () =>
          import('./privacy/presentation/privacy.page').then((m) => m.PrivacyPage),
      })),
      {
        path: '',
        redirectTo: '/tabs/catalog',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: 'auth',
    children: [
      {
        path: 'login',
        loadComponent: () =>
          import('./auth/presentation/login/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'register',
        loadComponent: () =>
          import('./auth/presentation/register/register.page').then((m) => m.RegisterPage),
      },
    ],
  },
  {
    path: '',
    redirectTo: '/tabs/catalog',
    pathMatch: 'full',
  },
  {
    path: '**',
    redirectTo: '/tabs/catalog',
  },
];
