import { Controller, Get, Module } from '@nestjs/common';
import { APP_NAME, APP_VERSION } from '@tharai/shared';
import { Public } from './common/auth/decorators';
import { CommonModule } from './common/common.module';
import { PrismaService } from './common/prisma/prisma.service';
import { IntegrationsModule } from './integrations/integrations.module';
import { AdminModule } from './modules/admin/admin.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DriversModule } from './modules/drivers/drivers.module';
import { OrgModule } from './modules/org/org.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { AdBlueModule } from './modules/adblue/adblue.module';
import { FuelModule } from './modules/fuel/fuel.module';
import { SiteDashboardModule } from './modules/org/site-dashboard.module';
import { TripsModule } from './modules/trips/trips.module';
import { FinanceModule } from './modules/finance/finance.module';
import { LoansModule } from './modules/loans/loans.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { TyresModule } from './modules/tyres/tyres.module';
import { MaintenanceModule } from './modules/maintenance/maintenance.module';
import { BatteryModule } from './modules/battery/battery.module';
import { GpsModule } from './modules/gps/gps.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { FormsModule } from './modules/forms/forms.module';
import { ReportsModule } from './modules/reports/reports.module';
import { PlanningModule } from './modules/planning/planning.module';
import { AlertsModule } from './modules/alerts/alerts.module';

@Controller('health')
class HealthController {
  constructor(private prisma: PrismaService) {}
  @Public()
  @Get()
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { ok: true, app: APP_NAME, version: APP_VERSION, time: new Date().toISOString() };
  }
}

@Module({
  imports: [
    CommonModule, IntegrationsModule, OrgModule, VehiclesModule, DriversModule, AdminModule, AttendanceModule, DashboardModule,
    // Phase 2
    TripsModule, FuelModule, AdBlueModule, SiteDashboardModule,
    // Phase 3
    FinanceModule, LoansModule, PayrollModule,
    // Phase 4
    TyresModule, MaintenanceModule, BatteryModule, GpsModule,
    // Phase 5
    ApprovalsModule, TicketsModule, FormsModule, ReportsModule, PlanningModule, AlertsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
