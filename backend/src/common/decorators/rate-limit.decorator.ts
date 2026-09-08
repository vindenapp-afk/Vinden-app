import { SetMetadata } from '@nestjs/common';

export const RateLimit = (routeClass: string) => SetMetadata('rate-limit-class', routeClass);
