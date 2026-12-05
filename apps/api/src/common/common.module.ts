import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuditService } from './audit.service';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AuthGuard } from './auth/guards';
import { HooksRegistry } from './crud/hooks';
import { ResourceController } from './crud/resource.controller';
import { ResourceService } from './crud/resource.service';
import { ExcelService } from './excel/excel.service';
import { PdfService } from './pdf/pdf.service';
import { PrismaModule } from './prisma/prisma.module';
import { SequenceService } from './sequence.service';
import { AttachmentsController } from './storage/attachments.controller';
import { LocalDiskStorage, StorageService } from './storage/storage';

@Global()
@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [AuthController, ResourceController, AttachmentsController],
  providers: [
    AuthService,
    { provide: APP_GUARD, useClass: AuthGuard },
    HooksRegistry,
    ResourceService,
    SequenceService,
    AuditService,
    ExcelService,
    PdfService,
    { provide: StorageService, useClass: LocalDiskStorage },
  ],
  exports: [AuthService, HooksRegistry, ResourceService, SequenceService, AuditService, ExcelService, PdfService, StorageService],
})
export class CommonModule {}
