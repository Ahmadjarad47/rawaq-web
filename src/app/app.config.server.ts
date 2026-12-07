import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { API_BASE_URL } from './data/http/api-client';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // prerender reads the anonymous public API through an absolute URL
    {
      provide: API_BASE_URL,
      useFactory: () => {
        const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
        return (env?.['RAWAQ_API_URL'] || 'http://localhost:5055').replace(/\/+$/, '') + '/api/v1';
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
