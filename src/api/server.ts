import Fastify from 'fastify';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { sessionExists, SessionExpiredError } from '../browser/session.js';
import { getPostById, getPostByUrl, listPosts } from '../db/repository.js';
import { queueStats, scrapeAndStore } from '../scrape/service.js';
import { isFacebookUrl } from '../scrape/url.js';

export function buildServer() {
  const app = Fastify({ loggerInstance: logger });

  // Optional API-key gate.
  if (config.apiKey) {
    app.addHook('onRequest', async (req, reply) => {
      if (req.url === '/health') return;
      if (req.headers['x-api-key'] !== config.apiKey) {
        reply.code(401).send({ error: 'invalid or missing x-api-key' });
      }
    });
  }

  app.get('/health', async () => ({
    status: 'ok',
    sessionPresent: sessionExists(),
    queue: queueStats(),
  }));

  // Trigger a scrape of a Facebook post URL.
  app.post<{ Body: { url?: string } }>('/scrape', async (req, reply) => {
    const url = req.body?.url?.trim();
    if (!url || !isFacebookUrl(url)) {
      return reply.code(400).send({ error: 'body must include a valid facebook.com `url`' });
    }
    if (!sessionExists()) {
      return reply.code(409).send({ error: 'no saved session; run `npm run login` first' });
    }
    try {
      const post = await scrapeAndStore(url);
      return reply.code(201).send(post);
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        return reply.code(401).send({ error: err.message });
      }
      req.log.error(err, 'scrape failed');
      return reply.code(502).send({ error: 'scrape failed', detail: (err as Error).message });
    }
  });

  // Look up an already-scraped post by db id or exact URL.
  app.get<{ Params: { id: string } }>('/posts/:id', async (req, reply) => {
    const post = getPostById(Number(req.params.id));
    return post ? post : reply.code(404).send({ error: 'not found' });
  });

  app.get<{ Querystring: { url?: string; limit?: string; offset?: string } }>(
    '/posts',
    async (req) => {
      if (req.query.url) {
        const post = getPostByUrl(req.query.url);
        return { total: post ? 1 : 0, posts: post ? [post] : [] };
      }
      const limit = Math.min(Number(req.query.limit) || 20, 100);
      const offset = Number(req.query.offset) || 0;
      return listPosts(limit, offset);
    },
  );

  return app;
}
