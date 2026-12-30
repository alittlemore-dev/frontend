import express from 'express';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { OpenApiDocument } from 'openapi-merge';
import { ApiSchemaAggregator, registerApiDocsRoutes } from './server-api-docs';

function schema(path: string, kind: 'string' | 'number' = 'string'): OpenApiDocument {
  return {
    openapi: '3.1.0',
    info: { title: 'docs', version: '0.1.0' },
    servers: [{ url: 'http://backend.internal' }],
    paths: {
      [path]: {
        get: {
          operationId: 'getItem',
          tags: ['api', 'items'],
          responses: {
            '200': {
              description: 'OK',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } },
            },
          },
        },
      },
    },
    components: { schemas: { Item: { type: kind } } },
  };
}

function jsonResponse(data: unknown): Response {
  return { ok: true, status: 200, json: async () => data } as Response;
}

describe('Unified OpenAPI', () => {
  let originalOrigin: string | undefined;
  let fetchSchema: jest.MockedFunction<typeof fetch>;
  let clock: number;
  let aggregator: ApiSchemaAggregator;

  beforeEach(() => {
    originalOrigin = process.env['API_SCHEMA_ORIGIN'];
    process.env['API_SCHEMA_ORIGIN'] = 'http://schema-edge.internal';
    clock = 0;
    fetchSchema = jest.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === '/openapi/content.json') return jsonResponse(schema('/api/content/pages'));
      if (path === '/openapi/auth.json') {
        const doc = schema('/api/auth/account/me');
        doc.security = [{ bearerAuth: [] }];
        doc.components!.securitySchemes = {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'PASETO' },
        };
        return jsonResponse(doc);
      }
      if (path === '/openapi/competency.json')
        return jsonResponse(schema('/api/articles', 'number'));
      if (path === '/openapi/personal-workspace.json') {
        const doc = schema('/api/resumes');
        doc.paths!['/api/resumes'].get!.security = [{ bearerAuth: [] }];
        doc.components!.securitySchemes = {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'PASETO' },
        };
        return jsonResponse(doc);
      }
      return jsonResponse(schema('/api/i18n/languages'));
    });
    aggregator = new ApiSchemaAggregator(fetchSchema, () => clock);
  });

  afterEach(() => {
    if (originalOrigin === undefined) delete process.env['API_SCHEMA_ORIGIN'];
    else process.env['API_SCHEMA_ORIGIN'] = originalOrigin;
    jest.restoreAllMocks();
  });

  it('preserves protected admin operations and PAT scope descriptions at the external service paths', async () => {
    fetchSchema.mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === '/openapi/content.json') return jsonResponse(schema('/api/content/pages'));
      if (path === '/openapi/competency.json') {
        const doc = schema('/api/admin/competency-matrix/questions');
        doc.paths!['/api/admin/competency-matrix/questions'].get!.description =
          'PAT permission: competency.matrix.read';
        doc.security = [{ bearerAuth: [] }];
        doc.components!.securitySchemes = {
          bearerAuth: { type: 'http', scheme: 'bearer' },
        };
        return jsonResponse(doc);
      }
      if (path === '/openapi/personal-workspace.json') {
        const doc = schema('/api/resumes');
        doc.paths!['/api/resumes'].post = {
          description: 'PAT permission: workspace.resumes.create',
          responses: { '201': { description: 'Created' } },
          security: [{ bearerAuth: [] }],
        };
        doc.components!.securitySchemes = {
          bearerAuth: { type: 'http', scheme: 'bearer' },
        };
        return jsonResponse(doc);
      }
      return jsonResponse(
        schema(path === '/openapi/auth.json' ? '/api/auth/account/me' : '/api/i18n/languages'),
      );
    });
    const doc = await aggregator.getSchema();
    const admin = doc.paths!['/api/competency/admin/competency-matrix/questions'].get!;
    expect(admin.description).toContain('competency.matrix.read');
    expect(admin.security).toEqual([{ CompetencybearerAuth: [] }]);
    expect(doc.paths!['/api/personal-workspace/resumes'].post!.description).toContain(
      'workspace.resumes.create',
    );
  });

  it('merges all external paths, refs, operation IDs, tags and effective security', async () => {
    const doc = await aggregator.getSchema();
    expect(Object.keys(doc.paths!)).toEqual([
      '/api/auth/account/me',
      '/api/competency/articles',
      '/api/personal-workspace/resumes',
      '/api/content/pages',
      '/api/i18n/languages',
    ]);
    expect(doc.info.title).toBe('alittlemore.dev API');
    expect(doc.servers).toEqual([{ url: '/' }]);
    expect(doc.security).toBeUndefined();
    expect(doc.paths!['/api/competency/articles'].get!.security).toEqual([]);
    expect(doc.paths!['/api/auth/account/me'].get!.security).toEqual([{ AuthbearerAuth: [] }]);
    expect(doc.paths!['/api/personal-workspace/resumes'].get!.security).toEqual([
      { PersonalWorkspacebearerAuth: [] },
    ]);
    expect(Object.keys(doc.components!.securitySchemes!)).toEqual([
      'AuthbearerAuth',
      'PersonalWorkspacebearerAuth',
    ]);
    const operations = Object.values(doc.paths!).map((item) => item.get!);
    expect(new Set(operations.map((operation) => operation.operationId)).size).toBe(5);
    expect(operations[1].tags).toEqual(['Competency / items']);
    for (const operation of operations) {
      const response = operation.responses['200'];
      if (!('content' in response)) throw new Error('Expected a response body');
      const reference = response.content!['application/json'].schema;
      if (!reference || !('$ref' in reference)) throw new Error('Expected a schema reference');
      const name = reference.$ref.split('/').at(-1)!;
      expect(doc.components!.schemas![name]).toBeDefined();
    }
    expect(
      Object.values(doc.components!.schemas!).some(
        (item) => 'type' in item && item.type === 'number',
      ),
    ).toBe(true);
    expect(fetchSchema).toHaveBeenCalledTimes(5);
    expect(fetchSchema.mock.calls.every(([, options]) => options?.redirect === 'error')).toBe(true);
  });

  it('keeps conflicting nested file schemas and bearer security attached to their own service', async () => {
    fetchSchema.mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === '/openapi/content.json') return jsonResponse(schema('/api/content/pages'));
      if (path === '/openapi/competency.json' || path === '/openapi/personal-workspace.json') {
        const purpose = path === '/openapi/competency.json' ? 'article_image' : 'resume_attachment';
        const doc = schema('/api/files');
        doc.paths!['/api/files'].get!.responses['200'] = {
          description: 'OK',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/File' } } },
        };
        doc.components = {
          schemas: {
            File: {
              type: 'object',
              properties: { purpose: { $ref: '#/components/schemas/FilePurpose' } },
            },
            FilePurpose: { type: 'string', enum: [purpose] },
          },
          securitySchemes: {
            bearerAuth: {
              type: 'http',
              scheme: 'bearer',
              bearerFormat: 'PASETO or personal API token',
            },
          },
        };
        doc.security = [{ bearerAuth: [] }];
        return jsonResponse(doc);
      }
      const doc = schema(
        path === '/openapi/auth.json' ? '/api/auth/account/me' : '/api/i18n/languages',
      );
      if (path === '/openapi/auth.json') {
        doc.security = [{ bearerAuth: [] }];
        doc.components!.securitySchemes = {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'PASETO or personal API token',
          },
        };
      }
      return jsonResponse(doc);
    });

    const doc = await aggregator.getSchema();
    for (const [path, purpose] of [
      ['/api/competency/files', 'article_image'],
      ['/api/personal-workspace/files', 'resume_attachment'],
    ]) {
      const response = doc.paths![path].get!.responses['200'];
      if (!('content' in response)) throw new Error('Expected a response body');
      const reference = response.content!['application/json'].schema;
      if (!reference || !('$ref' in reference)) throw new Error('Expected a file reference');
      const file = doc.components!.schemas![reference.$ref.split('/').at(-1)!];
      if (!('properties' in file)) throw new Error('Expected file properties');
      const purposeReference = file.properties!['purpose'];
      if (!('$ref' in purposeReference)) throw new Error('Expected a purpose reference');
      const purposeSchema = doc.components!.schemas![purposeReference.$ref.split('/').at(-1)!];
      expect(purposeSchema).toEqual({ type: 'string', enum: [purpose] });
    }
    const protectedOperations = [
      doc.paths!['/api/auth/account/me'].get!,
      doc.paths!['/api/competency/files'].get!,
      doc.paths!['/api/personal-workspace/files'].get!,
    ];
    expect(protectedOperations.map((operation) => Object.keys(operation.security![0]))).toEqual([
      ['AuthbearerAuth'],
      ['CompetencybearerAuth'],
      ['PersonalWorkspacebearerAuth'],
    ]);
    for (const operation of protectedOperations) {
      expect(operation.security).toHaveLength(1);
      for (const scheme of Object.keys(operation.security![0])) {
        expect(doc.components!.securitySchemes![scheme]).toEqual({
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'PASETO or personal API token',
        });
      }
    }
  });

  it('shares an in-flight refresh and expires the complete cache after 30 seconds', async () => {
    const [first, concurrent] = await Promise.all([aggregator.getSchema(), aggregator.getSchema()]);
    expect(first).toBe(concurrent);
    expect(fetchSchema).toHaveBeenCalledTimes(5);
    clock = 29_999;
    expect(await aggregator.getSchema()).toBe(first);
    clock = 30_000;
    expect(await aggregator.getSchema()).not.toBe(first);
    expect(fetchSchema).toHaveBeenCalledTimes(10);
  });

  it('rejects a failed service without returning a partial or expired schema and retries', async () => {
    await aggregator.getSchema();
    clock = 30_000;
    fetchSchema.mockResolvedValueOnce({ ok: false, status: 502 } as Response);
    await expect(aggregator.getSchema()).rejects.toThrow('Auth: HTTP 502');
    expect(Object.keys((await aggregator.getSchema()).paths!)).toHaveLength(5);
  });

  it('identifies invalid JSON and malformed source documents', async () => {
    fetchSchema.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new SyntaxError();
      },
    } as Response);
    await expect(aggregator.getSchema()).rejects.toThrow('Auth: schema unavailable or invalid');
    fetchSchema.mockResolvedValueOnce(jsonResponse({ openapi: '3.1.0', info: {}, paths: {} }));
    await expect(aggregator.getSchema()).rejects.toThrow('Auth: schema unavailable or invalid');
  });

  it('bounds source fetches with a five-second abort signal', async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    fetchSchema.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'));
    await expect(aggregator.getSchema()).rejects.toThrow('Auth: schema unavailable or invalid');
    expect(timeout).toHaveBeenCalledWith(5_000);
    expect(fetchSchema.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports incompatible source versions as an aggregation failure', async () => {
    const incompatible = schema('/api/auth/login');
    incompatible.openapi = '3.0.3';
    fetchSchema.mockResolvedValueOnce(jsonResponse(incompatible));
    await expect(aggregator.getSchema()).rejects.toThrow('mixed-openapi-versions');
  });

  it('requires an explicit schema origin', async () => {
    delete process.env['API_SCHEMA_ORIGIN'];
    await expect(aggregator.getSchema()).rejects.toThrow('API_SCHEMA_ORIGIN is required');
    expect(fetchSchema).not.toHaveBeenCalled();
  });

  it('serves standalone Swagger assets and responds 503 with a source-specific error', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSchema;
    const app = express();
    registerApiDocsRoutes(app);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const html = await request(`${origin}/api/docs`);
      expect(html.status).toBe(200);
      expect(html.body).toContain('/api/docs/initializer.js');
      expect(html.body).not.toContain('cdn.');
      expect((await request(`${origin}/api/docs/swagger-ui.css`)).status).toBe(200);
      expect((await request(`${origin}/api/docs/swagger-ui-bundle.js`)).status).toBe(200);
      expect((await request(`${origin}/api/docs/package.json`)).status).toBe(404);
      const initializer = await request(`${origin}/api/docs/initializer.js`);
      expect(initializer.body).toContain("url: '/api/openapi.json'");
      expect(initializer.body).toContain('persistAuthorization: false');
      fetchSchema.mockResolvedValueOnce({ ok: false, status: 503 } as Response);
      const failed = await request(`${origin}/api/openapi.json?url=http://untrusted.example`);
      expect(failed.status).toBe(503);
      expect(JSON.parse(failed.body).detail).toContain('Auth');
      const successful = await request(`${origin}/api/openapi.json`);
      expect(successful.status).toBe(200);
      expect(JSON.parse(successful.body).info.title).toBe('alittlemore.dev API');
    } finally {
      globalThis.fetch = originalFetch;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

function request(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    get(url, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      response.on('end', () => resolve({ status: response.statusCode!, body }));
    }).on('error', reject);
  });
}
