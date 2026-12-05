import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { Ctx } from '../auth/decorators';
import type { RequestCtx } from '../auth/request-ctx';
import { PrismaService } from '../prisma/prisma.service';
import { parseBody } from '../validation';
import { StorageService } from './storage';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'application/pdf', 'image/webp']);

/** Files on any record: /attachments?entityType=Vehicle&entityId=… */
@Controller('attachments')
export class AttachmentsController {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  @Get()
  list(@Ctx() ctx: RequestCtx, @Query('entityType') entityType: string, @Query('entityId') entityId: string) {
    if (!entityType || !entityId) throw new BadRequestException('entityType and entityId are required');
    return this.prisma.forTenant(ctx).attachment.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'desc' } });
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async upload(@Ctx() ctx: RequestCtx, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown) {
    if (!file) throw new BadRequestException('No file uploaded');
    if (!ALLOWED.has(file.mimetype)) throw new BadRequestException('Only JPG, PNG, WEBP or PDF files are allowed');
    const meta = parseBody(z.object({ entityType: z.string().min(1), entityId: z.string().min(1), docType: z.string().optional() }), body);
    const storageKey = await this.storage.put(ctx.companyId, file.originalname, file.buffer);
    return this.prisma.forTenant(ctx).attachment.create({
      data: {
        companyId: ctx.companyId,
        entityType: meta.entityType,
        entityId: meta.entityId,
        docType: meta.docType ?? null,
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storageKey,
      },
    });
  }

  @Get(':id/file')
  async download(@Ctx() ctx: RequestCtx, @Param('id') id: string, @Res() res: Response) {
    const a = await this.prisma.forTenant(ctx).attachment.findFirst({ where: { id } });
    if (!a) throw new NotFoundException('File not found');
    res.setHeader('Content-Type', a.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(a.fileName)}"`);
    (await this.storage.stream(a.storageKey)).pipe(res);
  }

  @Delete(':id')
  async remove(@Ctx() ctx: RequestCtx, @Param('id') id: string) {
    const db = this.prisma.forTenant(ctx);
    const a = await db.attachment.findFirst({ where: { id } });
    if (!a) throw new NotFoundException('File not found');
    await db.attachment.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }
}
