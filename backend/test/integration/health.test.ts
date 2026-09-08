import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { setupTestContainers } from '../setup/test-containers';

describe('HealthController (Integration)', () => {
  let app: INestApplication;
  let containers: any;

  beforeAll(async () => {
    containers = await setupTestContainers();
    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  it('/api/v1/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toEqual('ok');
      });
  });

  it('/api/v1/ready (GET)', () => {
    return request(app.getHttpServer()).get('/api/v1/ready').expect(200);
  });
});
