// Expone la API simulada (src/mocks/server.ts) por HTTP en http://localhost:8080/api.
// Sirve para ejecutar la colección Postman/Newman antes de que exista el backend real,
// y para que "npm run dev" funcione contra ella sin modo mock en el navegador.
//   npm run api:mock            (puerto 8080)
//   PORT=9090 npm run api:mock
import { createServer as createHttpServer } from 'node:http';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT ?? 8080);

const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { crearMockFetch, reiniciarMock } = await vite.ssrLoadModule('/src/mocks/server.ts');
reiniciarMock(false);
const mockFetch = crearMockFetch({ persistir: false });

const server = createHttpServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
    if (!url.pathname.startsWith('/api/')) {
      res.writeHead(404).end();
      return;
    }
    if (url.pathname === '/api/_reset' && req.method === 'POST') {
      reiniciarMock(false);
      res.writeHead(204).end();
      return;
    }
    const tipo = req.headers['content-type'] ?? '';
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const request = new Request(url, { method: req.method, headers: req.headers, body: Readable.toWeb(req), duplex: 'half' });
      if (tipo.startsWith('multipart/form-data')) body = await request.formData();
      else {
        const texto = await request.text();
        body = texto ? JSON.parse(texto) : undefined;
      }
    }
    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    const { status, data } = await mockFetch(req.method ?? 'GET', url.pathname.slice(4), url.searchParams, body, token);
    if (status === 204 || data === undefined) {
      res.writeHead(status === 200 ? 204 : status).end();
      return;
    }
    res.writeHead(status, { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  } catch (e) {
    console.error(e);
    res.writeHead(400, { 'Content-Type': 'application/problem+json' }).end(JSON.stringify({ title: 'Petición no válida', status: 400 }));
  }
});

server.listen(PORT, () => console.log(`API simulada en http://localhost:${PORT}/api  (POST /api/_reset reinicia los datos)`));
