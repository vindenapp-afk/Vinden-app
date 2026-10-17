import { RequestMethod, type INestApplication } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
  type OperationObject,
  type ResponsesObject,
} from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

export const API_PREFIX = 'api/v1';
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/**
 * The one definition of the public OpenAPI document. main.ts serves it at
 * /api/docs (non-production), and scripts/api/export-openapi.ts writes it to
 * docs/api/openapi.json, which a unit test keeps in step with the code.
 *
 * On top of what @nestjs/swagger derives from the controllers it states two
 * things every route has but no decorator declares:
 *   - auth: the global JWT guard protects every route except @Public() ones,
 *     so operations get `bearer` security and public ones an explicit `[]`;
 *   - errors: every failure uses the problem-details body written by
 *     HttpExceptionFilter (`Problem` schema), as the `default` response.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Hatch API')
    .setDescription('Hatch professional networking platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const doc = cleanupOpenApiDoc(SwaggerModule.createDocument(app, config));
  return describeAuthAndErrors(doc, publicOperations(app));
}

/** "METHOD /api/v1/path/{param}" for every handler marked @Public(). */
export function publicOperations(app: INestApplication): Set<string> {
  const found = new Set<string>();
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const ctrl = wrapper.metatype as (new (...args: never[]) => unknown) | null;
      if (!ctrl?.prototype) continue;
      const base = Reflect.getMetadata(PATH_METADATA, ctrl) ?? '';
      const classPublic = Reflect.getMetadata(IS_PUBLIC_KEY, ctrl) === true;
      for (const name of Object.getOwnPropertyNames(ctrl.prototype)) {
        const handler = (ctrl.prototype as Record<string, unknown>)[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler);
        const path = Reflect.getMetadata(PATH_METADATA, handler);
        if (method === undefined || path === undefined) continue;
        if (!classPublic && Reflect.getMetadata(IS_PUBLIC_KEY, handler) !== true) continue;
        found.add(`${RequestMethod[method]} ${openApiPath(base, path)}`);
      }
    }
  }
  return found;
}

function openApiPath(base: string, path: string | string[]): string {
  const route = Array.isArray(path) ? path[0] : path;
  const joined = [API_PREFIX, base, route].map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
  return `/${joined}`.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function describeAuthAndErrors(doc: OpenAPIObject, publicOps: Set<string>): OpenAPIObject {
  doc.components ??= {};
  doc.components.schemas ??= {};
  doc.components.schemas.Problem = {
    type: 'object',
    description: 'Problem details (RFC 9457 shape) written by HttpExceptionFilter for every error.',
    required: ['type', 'title', 'status', 'detail', 'instance', 'request_id'],
    properties: {
      type: { type: 'string', example: 'https://api.hatch.app/errors/validation-error' },
      title: { type: 'string', example: 'Validation Error' },
      status: { type: 'integer', example: 422 },
      detail: { type: 'string' },
      instance: { type: 'string', description: 'Request path', example: '/api/v1/posts' },
      request_id: { type: 'string', description: 'Correlates with server logs (X-Request-Id)' },
      errors: {
        type: 'array',
        description: 'Present for validation errors (422)',
        items: {
          type: 'object',
          properties: {
            path: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'integer' }] } },
            code: { type: 'string' },
            message: { type: 'string' },
          },
        },
      },
    },
  };
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of HTTP_METHODS) {
      const op = (item as Record<string, OperationObject | undefined>)[method];
      if (!op) continue;
      op.security = publicOps.has(`${method.toUpperCase()} ${path}`) ? [] : [{ bearer: [] }];
      const responses: ResponsesObject = (op.responses ??= {});
      responses.default ??= {
        description: 'Error (problem details)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Problem' } } },
      };
    }
  }
  return doc;
}
