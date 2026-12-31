import {
  BadRequestException, Body, Controller, Get, Header, HttpCode, Inject, Logger, Post, Res, ServiceUnavailableException,
} from '@nestjs/common';
import type { Response } from 'express';
import { chatRequest } from './chat-contracts';
import { ChatToolsService } from './chat-tools.service';
import { designRequest, Emit, parse, reviewRequest } from './contracts';
import { DesignService } from './design.service';
import { ModelSelection, ModelService } from './model.service';
import { PPT_AGENT_OPTIONS, type PptAgentOptions } from './options';
import { ReviewService } from './review.service';

@Controller()
export class SlidesController {
  private readonly logger = new Logger(SlidesController.name);

  constructor(private readonly models: ModelService, private readonly design: DesignService,
    private readonly review: ReviewService,
    private readonly chatTools: ChatToolsService,
    @Inject(PPT_AGENT_OPTIONS) private readonly options: PptAgentOptions) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  async status() {
    if (this.options.mode === 'demo') return { mode: 'demo', vision: false };
    try {
      const { model, visionModel } = await this.models.resolve(AbortSignal.timeout(5000));
      return { mode: 'llm', model, vision: Boolean(visionModel), ...(this.options.toolCalling && { toolCalls: true }) };
    } catch {
      return { mode: 'offline', vision: false };
    }
  }

  @Post('design')
  @HttpCode(200)
  draw(@Body() body: unknown, @Res() res: Response) {
    const input = parse(designRequest, body);
    return this.stream(res, 'draft', (selected, signal, emit) =>
      this.design.draw(input, selected.model, signal, emit));
  }

  @Post('chat')
  @HttpCode(200)
  chat(@Body() body: unknown, @Res() res: Response) {
    if (!this.options.toolCalling) throw new ServiceUnavailableException('Chat tools are not enabled.');
    const input = parse(chatRequest, body);
    return this.stream(res, 'chat', (selected, signal, emit) =>
      this.chatTools.run(input, selected.model, signal, emit));
  }

  @Post('review')
  @HttpCode(200)
  assess(@Body() body: unknown, @Res() res: Response) {
    const input = parse(reviewRequest, body);
    const expected = this.options.visionModel ? input.deck.slides.length : 0;
    if (input.images.length !== expected) throw new BadRequestException('Invalid review image count.');
    return this.stream(res, 'review', (selected, signal, emit) =>
      this.review.assess(input, selected, signal, emit));
  }

  private async stream(res: Response, stage: string,
    work: (selected: ModelSelection, signal: AbortSignal, emit: Emit) => Promise<void>) {
    if (this.options.mode === 'demo') throw new ServiceUnavailableException('Demo mode only.');
    const controller = new AbortController();
    const { signal } = controller;
    const abort = () => controller.abort();
    const timer = setTimeout(abort, this.options.timeoutMs ?? 240000);
    res.once('close', abort);
    try {
      const selected = await this.models.resolve(signal);
      signal.throwIfAborted();
      res.set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      const emit: Emit = event => {
        signal.throwIfAborted();
        timer.refresh();
        if (event.type === 'stage') stage = String(event.stage);
        const line = JSON.stringify(event) + '\n';
        if (event.type === 'error') res.end(line);
        else res.write(line);
      };
      await work(selected, signal, emit);
      if (!res.writableEnded) {
        emit({ type: 'done' });
        res.end();
      }
    } catch (error) {
      if (res.destroyed) return;
      if (!res.headersSent) throw error;
      const message = signal.aborted ? 'Local model timed out.' : 'The model could not complete the ' + stage + ' step. Please retry.';
      this.logger.warn('Generation failed during ' + stage + ' (' + (error instanceof Error ? error.name : 'unknown') + ')');
      res.end(JSON.stringify({ type: 'error', error: message }) + '\n');
    } finally {
      clearTimeout(timer);
      res.off('close', abort);
      abort();
    }
  }
}
