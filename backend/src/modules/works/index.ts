export { WorksModule } from './works.module';
export { VouchesService } from './vouches.service';
export { WorkAnalyticsService } from './work-analytics.service';
// Vinden V1: the verification module reads work visibility through the barrel.
export { loadVisibleWorkOr404 } from './work-access.helper';
