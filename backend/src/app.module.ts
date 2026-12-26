import { Module } from '@nestjs/common';
import { ModelService } from './model.service';
import { DesignService } from './design.service';
import { ReviewService } from './review.service';
import { SlidesController } from './slides.controller';

@Module({ providers: [ModelService], exports: [ModelService] })
class ModelModule {}

@Module({
  imports: [ModelModule],
  controllers: [SlidesController],
  providers: [DesignService, ReviewService],
})
export class AppModule {}
