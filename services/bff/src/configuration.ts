import {
  createBffHttpConfiguration,
  readGrpcAddress,
  readRpcKey,
  readWorkspaceRpcKey,
} from '@retcon/platform';

function readTimeout(
  name:
    | 'BFF_AUTH_HTTP_TIMEOUT_MS'
    | 'BFF_GRPC_TIMEOUT_MS'
    | 'BFF_COMMERCE_TIMEOUT_MS'
    | 'BFF_SETTLEMENTS_TIMEOUT_MS'
    | 'BFF_LOGISTICS_TIMEOUT_MS'
    | 'BFF_REPORTING_TIMEOUT_MS'
    | 'BFF_DOCUMENTS_TIMEOUT_MS'
    | 'BFF_NOTIFICATIONS_TIMEOUT_MS'
    | 'BFF_TRACKING_TIMEOUT_MS',
  fallback = 2000,
) {
  const timeout = Number(process.env[name] ?? fallback);
  if (
    !Number.isInteger(timeout) ||
    timeout < 50 ||
    timeout > (name === 'BFF_REPORTING_TIMEOUT_MS' ? 20_000 : 10_000)
  ) {
    throw new Error(`${name} must be within the service timeout range`);
  }
  return timeout;
}

export function bffConfiguration() {
  const authUrl = URL.parse(process.env.BFF_AUTH_HTTP_URL ?? 'http://127.0.0.1:3001');
  if (
    !authUrl ||
    !['http:', 'https:'].includes(authUrl.protocol) ||
    authUrl.username ||
    authUrl.password ||
    authUrl.pathname !== '/' ||
    authUrl.search ||
    authUrl.hash
  ) {
    throw new Error('BFF_AUTH_HTTP_URL must be an HTTP origin');
  }

  return {
    http: createBffHttpConfiguration(),
    session: { name: process.env.SESSION_NAME ?? 'retcon.sid' },
    authHttp: { origin: authUrl.origin, timeoutMs: readTimeout('BFF_AUTH_HTTP_TIMEOUT_MS') },
    registryRpc: {
      target: readGrpcAddress('BFF_REGISTRY_GRPC_TARGET'),
      key: process.env.REGISTRY_RPC_SECRET === undefined ? null : readRpcKey('REGISTRY_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_GRPC_TIMEOUT_MS'),
    },
    inventoryRpc: {
      target: readGrpcAddress('BFF_INVENTORY_GRPC_TARGET'),
      key:
        process.env.INVENTORY_RPC_SECRET === undefined ? null : readRpcKey('INVENTORY_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_GRPC_TIMEOUT_MS'),
    },
    commerceRpc: {
      target: readGrpcAddress('BFF_COMMERCE_GRPC_TARGET'),
      key: process.env.COMMERCE_RPC_SECRET === undefined ? null : readRpcKey('COMMERCE_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_COMMERCE_TIMEOUT_MS', 10000),
    },
    settlementsRpc: {
      target: readGrpcAddress('BFF_SETTLEMENTS_GRPC_TARGET'),
      key:
        process.env.SETTLEMENTS_RPC_SECRET === undefined
          ? null
          : readRpcKey('SETTLEMENTS_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_SETTLEMENTS_TIMEOUT_MS', 10000),
    },
    logisticsRpc: {
      target: readGrpcAddress('BFF_LOGISTICS_GRPC_TARGET'),
      key:
        process.env.LOGISTICS_RPC_SECRET === undefined ? null : readRpcKey('LOGISTICS_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_LOGISTICS_TIMEOUT_MS', 10000),
    },
    reportingRpc: {
      target: readGrpcAddress('BFF_REPORTING_GRPC_TARGET'),
      key:
        process.env.REPORTING_RPC_SECRET === undefined ? null : readRpcKey('REPORTING_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_REPORTING_TIMEOUT_MS', 18000),
    },
    documentsRpc: {
      target: readGrpcAddress('BFF_DOCUMENTS_GRPC_TARGET'),
      key:
        process.env.DOCUMENTS_RPC_SECRET === undefined ? null : readRpcKey('DOCUMENTS_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_DOCUMENTS_TIMEOUT_MS', 10000),
    },
    notificationsRpc: {
      target: readGrpcAddress('BFF_NOTIFICATIONS_GRPC_TARGET'),
      key:
        process.env.NOTIFICATIONS_RPC_SECRET === undefined
          ? null
          : readRpcKey('NOTIFICATIONS_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_NOTIFICATIONS_TIMEOUT_MS', 10000),
    },
    trackingRpc: {
      target: readGrpcAddress('BFF_TRACKING_GRPC_TARGET'),
      key: process.env.TRACKING_RPC_SECRET === undefined ? null : readRpcKey('TRACKING_RPC_SECRET'),
      timeoutMs: readTimeout('BFF_TRACKING_TIMEOUT_MS', 10000),
    },
    workspaceRpc: {
      target: readGrpcAddress('BFF_AUTH_GRPC_TARGET'),
      timeoutMs: readTimeout('BFF_GRPC_TIMEOUT_MS'),
      key: readWorkspaceRpcKey(),
    },
  };
}
