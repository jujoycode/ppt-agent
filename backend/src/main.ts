import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['warn', 'error'] });
  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: '12mb' });
  if (process.env.WEB_ORIGIN) app.enableCors({ origin: process.env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();
  return app;
}

if (require.main === module) {
  void createApp().then(async app => {
    const port = Number(process.env.PORT || 3001);
    await app.listen(port, process.env.HOST || '127.0.0.1');
    console.log('Slidecraft API listening on port ' + port);
  });
}
