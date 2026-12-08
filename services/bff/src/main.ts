import 'reflect-metadata';
import { bootstrap } from '@retcon/platform';
import { AppModule } from './app.module';

void bootstrap(AppModule, 'bff').catch(() => {
  console.error('bff startup failed; check configuration and dependencies');
  process.exitCode = 1;
});
