import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { Can, Ctx } from '../auth/decorators';
import type { RequestCtx } from '../auth/request-ctx';
import { ExcelService } from '../excel/excel.service';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { parseBody } from '../validation';
import { ResourceService, type ListQuery } from './resource.service';

/**
 * Generic REST for every resource in @tharai/shared RESOURCES:
 *   GET    /r/:resource             list (filters, paging, sort)
 *   GET    /r/:resource/kpis        KPI tiles
 *   GET    /r/:resource/lookup      id/label options for selects (any logged-in user)
 *   GET    /r/:resource/export      ?format=xlsx|pdf&cols=a,b
 *   GET    /r/:resource/import/template
 *   POST   /r/:resource/import/preview   (multipart "file")
 *   POST   /r/:resource/import/commit    { rows: [{rowNo, data}] }
 *   GET    /r/:resource/:id
 *   POST   /r/:resource
 *   PATCH  /r/:resource/:id
 *   DELETE /r/:resource/:id
 *   POST   /r/:resource/:id/deactivate  { date, reason }
 *   POST   /r/:resource/:id/activate
 */
@Controller('r/:resource')
export class ResourceController {
  constructor(
    private svc: ResourceService,
    private excel: ExcelService,
    private pdf: PdfService,
    private prisma: PrismaService,
  ) {}

  @Get()
  @Can(null, 'view')
  list(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Query() q: ListQuery) {
    return this.svc.list(r, ctx, q);
  }

  @Get('kpis')
  @Can(null, 'view')
  kpis(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Query() q: ListQuery) {
    return this.svc.kpis(r, ctx, q);
  }

  @Get('lookup')
  lookup(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Query() q: ListQuery) {
    return this.svc.lookup(r, ctx, q);
  }

  @Get('export')
  @Can(null, 'export')
  async export(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Query() q: ListQuery, @Res() res: Response) {
    const def = this.svc.def(r);
    const { rows } = await this.svc.list(r, ctx, { ...q, page: '1', limit: '10000' });
    const cols = this.excel.columnsFor(def, q.cols ? q.cols.split(',') : undefined);
    const title = q.inactive === '1' ? `Inactive ${def.labelPlural}` : def.labelPlural;
    const stamp = new Date().toISOString().slice(0, 10);
    if (q.format === 'pdf') {
      const company = await this.prisma.company.findUnique({ where: { id: ctx.companyId } });
      const buf = await this.pdf.table(title, company?.name ?? '', cols, rows);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${def.key}-${stamp}.pdf"`);
      return res.send(buf);
    }
    const buf = await this.excel.toWorkbook(title, cols, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${def.key}-${stamp}.xlsx"`);
    return res.send(buf);
  }

  @Get('import/template')
  @Can(null, 'add')
  async template(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Res() res: Response) {
    const def = this.svc.def(r);
    const buf = await this.excel.template(def, ctx);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${def.key}-template.xlsx"`);
    return res.send(buf);
  }

  @Post('import/preview')
  @Can(null, 'add')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  preview(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach the filled template as "file"');
    return this.excel.preview(this.svc.def(r), ctx, file.buffer);
  }

  @Post('import/commit')
  @Can(null, 'add')
  commit(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Body() body: unknown) {
    const { rows } = parseBody(z.object({ rows: z.array(z.object({ rowNo: z.number(), data: z.record(z.any()) })).max(5000) }), body);
    return this.excel.commit(this.svc.def(r), ctx, rows);
  }

  @Get(':id')
  @Can(null, 'view')
  get(@Param('resource') r: string, @Param('id') id: string, @Ctx() ctx: RequestCtx) {
    return this.svc.get(r, ctx, id);
  }

  @Post()
  @Can(null, 'add')
  create(@Param('resource') r: string, @Ctx() ctx: RequestCtx, @Body() body: unknown) {
    return this.svc.create(r, ctx, body);
  }

  @Patch(':id')
  @Can(null, 'edit')
  update(@Param('resource') r: string, @Param('id') id: string, @Ctx() ctx: RequestCtx, @Body() body: unknown) {
    return this.svc.update(r, ctx, id, body);
  }

  @Delete(':id')
  @Can(null, 'delete')
  remove(@Param('resource') r: string, @Param('id') id: string, @Ctx() ctx: RequestCtx) {
    return this.svc.remove(r, ctx, id);
  }

  @Post(':id/deactivate')
  @Can(null, 'edit')
  deactivate(@Param('resource') r: string, @Param('id') id: string, @Ctx() ctx: RequestCtx, @Body() body: { date?: string; reason?: string }) {
    return this.svc.setActive(r, ctx, id, false, body ?? {});
  }

  @Post(':id/activate')
  @Can(null, 'edit')
  activate(@Param('resource') r: string, @Param('id') id: string, @Ctx() ctx: RequestCtx) {
    return this.svc.setActive(r, ctx, id, true);
  }
}
