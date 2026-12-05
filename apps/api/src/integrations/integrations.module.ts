import { Global, Module } from '@nestjs/common';
import { createEChallanProvider } from './echallan/echallan';
import { createSarathiProvider } from './sarathi/sarathi';
import { createVahanProvider } from './vahan/vahan';

export const VAHAN = 'VAHAN_PROVIDER';
export const SARATHI = 'SARATHI_PROVIDER';
export const ECHALLAN = 'ECHALLAN_PROVIDER';

/** External adapters. Each token resolves to a stub until a real provider is configured. */
@Global()
@Module({
  providers: [
    { provide: VAHAN, useFactory: createVahanProvider },
    { provide: SARATHI, useFactory: createSarathiProvider },
    { provide: ECHALLAN, useFactory: createEChallanProvider },
  ],
  exports: [VAHAN, SARATHI, ECHALLAN],
})
export class IntegrationsModule {}
