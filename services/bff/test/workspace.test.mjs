import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  credentials,
  loadPackageDefinition,
  Metadata,
  Server,
  ServerCredentials,
  status,
} from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { workspaceGrpc } from '@retcon/contracts';
import { bootstrap } from '@retcon/platform';
import jwt from 'jsonwebtoken';
import { WorkspaceRpcController } from '../../auth/dist/modules/workspace/workspace-rpc.controller.js';
import { AppModule } from '../dist/app.module.js';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

test(
  'workspace authenticates the caller, isolates organizations and enforces the RPC deadline',
  { timeout: 10_000 },
  async (t) => {
    const key = randomBytes(32);
    const actor = { id: randomUUID(), role: 'OPERATOR', tenantId: randomUUID() };
    const organization = { id: actor.tenantId, name: 'Retcon Warehouse', active: true };
    const otherOrganization = randomUUID();
    let revocation = false;
    const authHttp = createServer((request, response) => {
      if (request.url === '/api/v1/health/ready') {
        response.writeHead(200).end();
        return;
      }
      assert.equal(request.url, '/api/v1/auth/me');
      const accepted =
        request.headers.cookie === 'retcon.sid=fixture' ||
        request.headers.authorization === 'Bearer fixture';
      response.writeHead(accepted && !revocation ? 200 : 401, {
        'Content-Type': 'application/json',
      });
      response.end(JSON.stringify(accepted && !revocation ? actor : {}));
    });
    const authPort = await listen(authHttp);
    t.after(() => authHttp.close());

    const authRpc = new WorkspaceRpcController(
      { getOrThrow: () => key },
      { findActiveById: (id) => (id === actor.id ? { ...actor, organization } : null) },
    );
    const { retcon } = loadPackageDefinition(loadSync(workspaceGrpc.protoPath));
    const service = retcon.identity.v1.WorkspaceService;
    const rpcServer = new Server();
    let stallRpc = false;
    rpcServer.addService(service.service, {
      getWorkspace(call, reply) {
        if (stallRpc) return;
        authRpc.getWorkspace(call.request, call.metadata).then(
          (result) => reply(null, result),
          (error) => reply(error.getError()),
        );
      },
    });
    const grpcPort = await new Promise((resolve, reject) => {
      rpcServer.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, port) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
    t.after(() => rpcServer.forceShutdown());

    const reservation = createServer();
    const bffPort = await listen(reservation);
    await new Promise((resolve) => reservation.close(resolve));
    Object.assign(process.env, {
      NODE_ENV: 'development',
      LOG_LEVEL: 'error',
      SWAGGER_ENABLED: 'false',
      HTTP_HOST: '127.0.0.1',
      CORS_ORIGINS: 'http://localhost:3000',
      SESSION_NAME: 'retcon.sid',
      BFF_PORT: String(bffPort),
      BFF_AUTH_HTTP_URL: `http://127.0.0.1:${authPort}`,
      BFF_AUTH_GRPC_TARGET: `127.0.0.1:${grpcPort}`,
      BFF_AUTH_HTTP_TIMEOUT_MS: '1000',
      BFF_GRPC_TIMEOUT_MS: '300',
      WORKSPACE_RPC_SECRET: key.toString('hex'),
    });
    const app = await bootstrap(AppModule, 'bff');
    t.after(() => app.close());

    const api = `http://127.0.0.1:${bffPort}/api/v1`;
    assert.equal((await fetch(`${api}/health/ready`)).status, 200);
    assert.equal((await fetch(`${api}/workspace`)).status, 401);

    const cookie = { Cookie: 'unrelated=private; retcon.sid=fixture' };
    const response = await fetch(`${api}/workspace`, {
      headers: { ...cookie, 'X-Tenant-ID': otherOrganization, 'X-Role': 'ADMIN' },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      user: { id: actor.id, role: actor.role },
      organization: { id: organization.id, name: organization.name },
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const bearer = { Authorization: 'Bearer fixture' };
    assert.equal(
      (await fetch(`${api}/workspace?organizationId=${actor.tenantId}`, { headers: bearer }))
        .status,
      200,
    );
    assert.equal(
      (await fetch(`${api}/workspace?organizationId=${otherOrganization}`, { headers: bearer }))
        .status,
      403,
    );

    const rawClient = new service(`127.0.0.1:${grpcPort}`, credentials.createInsecure());
    t.after(() => rawClient.close());
    const rawCall = (metadata, input = {}) =>
      new Promise((resolve, reject) => {
        rawClient.getWorkspace(
          input,
          metadata,
          { deadline: new Date(Date.now() + 1500) },
          (error, data) => {
            if (error) reject(error);
            else resolve(data);
          },
        );
      });

    const proof = (
      secret,
      audience = workspaceGrpc.audience,
      expiresIn = workspaceGrpc.contextTtlSeconds,
    ) =>
      jwt.sign({ tenantId: actor.tenantId, role: actor.role, requestId: randomUUID() }, secret, {
        algorithm: 'HS256',
        audience,
        issuer: workspaceGrpc.issuer,
        subject: actor.id,
        expiresIn,
      });
    const metadata = new Metadata();
    metadata.set('x-tenant-id', actor.tenantId);
    await assert.rejects(rawCall(metadata), { code: status.UNAUTHENTICATED });
    for (const token of [
      proof(Buffer.alloc(32)),
      proof(key, 'another-service'),
      proof(key, workspaceGrpc.audience, -15),
    ]) {
      metadata.set(workspaceGrpc.metadataKey, token);
      await assert.rejects(rawCall(metadata), { code: status.UNAUTHENTICATED });
    }
    metadata.set(workspaceGrpc.metadataKey, proof(key));
    await assert.rejects(rawCall(metadata, { organizationId: otherOrganization }), {
      code: status.PERMISSION_DENIED,
    });

    stallRpc = true;
    assert.equal((await fetch(`${api}/workspace`, { headers: cookie })).status, 504);
    stallRpc = false;
    assert.equal((await fetch(`${api}/workspace`, { headers: cookie })).status, 200);

    revocation = true;
    assert.equal((await fetch(`${api}/workspace`, { headers: cookie })).status, 401);
    rpcServer.forceShutdown();
    revocation = false;
    assert.equal((await fetch(`${api}/workspace`, { headers: cookie })).status, 503);
  },
);
