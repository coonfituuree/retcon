# Workspace read through the BFF

The workspace screen needs the current user, role and organization. Auth already owns this data and checks browser sessions and access tokens. The new BFF serves `GET /api/v1/workspace` and uses the existing Auth HTTP profile route to authenticate each request.

## Request and trust boundary

1. Nginx routes the workspace request to the BFF. Direct Auth routes keep their existing HTTP entry point.
2. The BFF sends the caller's Bearer token or configured session cookie to `GET /api/v1/auth/me`. Auth checks the active session and returns the identity. The BFF derives the user ID, tenant ID and role from that response.
3. The BFF calls the unary `retcon.identity.v1.WorkspaceService/GetWorkspace` RPC. It attaches a signed context with the user, tenant, role and request ID. The context uses HS256, a dedicated shared key, a fixed issuer and audience and a 15-second lifetime. The gRPC listener is loopback-only in local Node.js development and has no published port in Compose.
4. Auth verifies the signature and claims on the RPC boundary and reads the current user and organization from PostgreSQL. An optional organization UUID is a requested resource. Auth checks it against the signed tenant before returning data. HTTP and RPC guards operate on their own transports.

The BFF has no database or Redis session store. Calling the existing Auth profile endpoint adds an HTTP hop and gives both clients the same session checks, including revocation. The workspace read exercises a regular business response; the BFF does not yet aggregate other services. A separate session lookup in the BFF would require access to Auth storage or a second implementation of authentication.

## Failure and verification

The BFF uses separate bounded timeouts for Auth HTTP and gRPC. A gRPC deadline returns HTTP 504, an unavailable channel returns 503 and an organization mismatch returns 403. Every client request triggers a fresh Auth session check. The configured request ID accompanies the HTTP call and the signed RPC context.

The shared key authenticates the BFF within the local deployment. Keep the key private to BFF and Auth. The development deployment sends the RPC over a private network without transport encryption. For communication across untrusted networks, use TLS and select a service identity mechanism before exposing RPC transport.

The automated check starts a real gRPC listener with the Auth workspace handler and a fixture for the Auth profile HTTP response. It covers accepted reads, foreign organizations, missing or invalid context, a stalled RPC and a stopped listener. The BFF and Auth can also be run with PostgreSQL and Redis for a full session check. See the [backend runbook](../architecture/backend.md#bff-and-grpc).

The implementation follows the NestJS transport and gRPC deadline documentation. [NestJS gRPC](https://docs.nestjs.com/microservices/grpc), [NestJS hybrid applications](https://docs.nestjs.com/faq/hybrid-application), [gRPC deadlines](https://grpc.io/docs/guides/deadlines/).
