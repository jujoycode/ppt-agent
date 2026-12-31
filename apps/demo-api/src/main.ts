import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { PptAgentOptions } from '@ppt-agent/nest';
import { AppModule } from './app.module';

export async function createApp(overrides: PptAgentOptions = {}) {
  const options: PptAgentOptions = {
    baseUrl: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    model: process.env.LLM_MODEL,
    visionModel: process.env.LLM_VISION_MODEL || undefined,
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || undefined,
    toolCalling: process.env.LLM_TOOL_CALLS === '1',
    mode: process.env.LLM_MODE === 'demo' ? 'demo' : 'llm',
    ...overrides,
  };
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(options), { logger: ['warn', 'error'] });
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
    console.log('PPT Agent API listening on port ' + port);
  });
}
