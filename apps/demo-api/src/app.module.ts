import { Module, type DynamicModule } from '@nestjs/common';
import { PptAgentModule, type PptAgentOptions } from '@ppt-agent/nest';

@Module({})
export class AppModule {
  static register(options: PptAgentOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [PptAgentModule.register(options)],
    };
  }
}
