import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/** Turn Prisma errors into friendly 4xx responses. */
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private log = new Logger('Prisma');

  catch(e: Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientValidationError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof Prisma.PrismaClientValidationError) {
      this.log.error(e.message);
      return res.status(HttpStatus.BAD_REQUEST).json({ statusCode: 400, message: 'Invalid request data' });
    }
    switch (e.code) {
      case 'P2002': {
        const target = (e.meta?.target as string[] | undefined)?.filter((t) => t !== 'companyId').join(', ');
        return res.status(HttpStatus.CONFLICT).json({ statusCode: 409, message: `A record with the same ${target || 'value'} already exists` });
      }
      case 'P2003':
        return res.status(HttpStatus.CONFLICT).json({ statusCode: 409, message: 'This record is linked to other records and cannot be changed this way' });
      case 'P2025':
        return res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, message: 'Record not found' });
      default:
        this.log.error(`${e.code}: ${e.message}`);
        return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Database error' });
    }
  }
}
