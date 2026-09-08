import { generateId } from '../../db/id.helper';
import { DomainEvent, DomainEventType } from './event-envelope';

export function createDomainEvent<T>(
  type: DomainEventType,
  entityType: string,
  entityId: string,
  actorId: string | null,
  payload: T,
): DomainEvent<T> {
  return {
    event_id: generateId(),
    type,
    occurred_at: new Date().toISOString(),
    actor_id: actorId,
    entity_type: entityType,
    entity_id: entityId,
    payload,
  };
}
