import { Module, type DynamicModule } from '@nestjs/common';
import { ChatToolsService } from './chat-tools.service';
import { DesignService } from './design.service';
import { ModelService } from './model.service';
import { PPT_AGENT_OPTIONS, type PptAgentOptions } from './options';
import { ReviewService } from './review.service';
import { SlidesController } from './slides.controller';

@Module({
  controllers: [SlidesController],
  providers: [ModelService, DesignService, ReviewService, ChatToolsService],
})
export class PptAgentModule {
  static register(options: PptAgentOptions = {}): DynamicModule {
    return {
      module: PptAgentModule,
      providers: [{ provide: PPT_AGENT_OPTIONS, useValue: { ...options } }],
    };
  }
}
