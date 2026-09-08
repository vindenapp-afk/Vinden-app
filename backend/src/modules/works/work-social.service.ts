import { Injectable } from '@nestjs/common';
import { WorkIntentStatus } from '@prisma/client';
import { PortfolioService } from '../content';
import { PutWorkSkillsDto, PutWorkIntentsDto } from './schemas/intent.schema';

/**
 * Stage 9 (WS4.3) — thin authz-then-barrel wrappers for the post-window work
 * metadata endpoints. The content module owns `work_skills`/`work_intents`
 * (authored state); these endpoints do routing + DTO only and delegate to the
 * content barrel, which performs the owner check + vouch-protection. This mirrors
 * the Stage-8 company→jobs pattern exactly.
 */
@Injectable()
export class WorkSocialService {
  constructor(private readonly portfolio: PortfolioService) {}

  setSkills(postId: string, userId: string, dto: PutWorkSkillsDto) {
    return this.portfolio.setWorkSkills(postId, userId, dto.skills);
  }

  setIntents(postId: string, userId: string, dto: PutWorkIntentsDto) {
    return this.portfolio.setWorkIntents(postId, userId, dto.intents);
  }

  setIntentStatus(postId: string, intentId: string, userId: string, status: WorkIntentStatus) {
    return this.portfolio.setIntentStatus(postId, intentId, userId, status);
  }
}
