export function readWorkspaceRpcKey() {
  return readRpcKey('WORKSPACE_RPC_SECRET');
}

export function readRpcKey(
  name:
    | 'WORKSPACE_RPC_SECRET'
    | 'REGISTRY_RPC_SECRET'
    | 'INVENTORY_RPC_SECRET'
    | 'REPORTING_RPC_SECRET'
    | 'REPORTING_INVENTORY_RPC_SECRET'
    | 'REPORTING_SETTLEMENTS_RPC_SECRET'
    | 'REPORTING_DOCUMENTS_RPC_SECRET'
    | 'DOCUMENTS_RPC_SECRET'
    | 'NOTIFICATIONS_RPC_SECRET'
    | 'DOCUMENTS_COMMERCE_RPC_SECRET'
    | 'COMMERCE_NOTIFICATIONS_RPC_SECRET'
    | 'TRACKING_NOTIFICATIONS_RPC_SECRET'
    | 'DOCUMENTS_NOTIFICATIONS_RPC_SECRET'
    | 'NOTIFICATIONS_INVENTORY_RPC_SECRET'
    | 'NOTIFICATIONS_REGISTRY_RPC_SECRET'
    | 'NOTIFICATIONS_TRACKING_RPC_SECRET'
    | 'TRACKING_RPC_SECRET'
    | 'TRACKING_LOGISTICS_RPC_SECRET'
    | 'LOGISTICS_RPC_SECRET'
    | 'LOGISTICS_COMMERCE_RPC_SECRET'
    | 'LOGISTICS_AUTH_RPC_SECRET'
    | 'SETTLEMENTS_RPC_SECRET'
    | 'SETTLEMENTS_COMMERCE_RPC_SECRET'
    | 'SETTLEMENTS_INVENTORY_RPC_SECRET'
    | 'COMMERCE_RPC_SECRET'
    | 'COMMERCE_REGISTRY_RPC_SECRET'
    | 'COMMERCE_INVENTORY_RPC_SECRET'
    | 'INVENTORY_REGISTRY_RPC_SECRET',
) {
  const secret = process.env[name];
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error(name + ' must be 32 bytes encoded as 64 hexadecimal characters');
  }
  return Buffer.from(secret, 'hex');
}

export function readGrpcAddress(
  name:
    | 'AUTH_GRPC_BIND'
    | 'BFF_AUTH_GRPC_TARGET'
    | 'REGISTRY_GRPC_BIND'
    | 'BFF_REGISTRY_GRPC_TARGET'
    | 'INVENTORY_GRPC_BIND'
    | 'REPORTING_GRPC_BIND'
    | 'BFF_REPORTING_GRPC_TARGET'
    | 'REPORTING_INVENTORY_GRPC_TARGET'
    | 'REPORTING_SETTLEMENTS_GRPC_TARGET'
    | 'REPORTING_DOCUMENTS_GRPC_TARGET'
    | 'DOCUMENTS_GRPC_BIND'
    | 'NOTIFICATIONS_GRPC_BIND'
    | 'BFF_DOCUMENTS_GRPC_TARGET'
    | 'BFF_NOTIFICATIONS_GRPC_TARGET'
    | 'DOCUMENTS_COMMERCE_GRPC_TARGET'
    | 'NOTIFICATIONS_INVENTORY_GRPC_TARGET'
    | 'NOTIFICATIONS_REGISTRY_GRPC_TARGET'
    | 'NOTIFICATIONS_TRACKING_GRPC_TARGET'
    | 'NOTICES_GRPC_TARGET'
    | 'TRACKING_GRPC_BIND'
    | 'BFF_TRACKING_GRPC_TARGET'
    | 'TRACKING_LOGISTICS_GRPC_TARGET'
    | 'LOGISTICS_GRPC_BIND'
    | 'BFF_LOGISTICS_GRPC_TARGET'
    | 'LOGISTICS_COMMERCE_GRPC_TARGET'
    | 'LOGISTICS_AUTH_GRPC_TARGET'
    | 'SETTLEMENTS_GRPC_BIND'
    | 'BFF_SETTLEMENTS_GRPC_TARGET'
    | 'SETTLEMENTS_COMMERCE_GRPC_TARGET'
    | 'SETTLEMENTS_INVENTORY_GRPC_TARGET'
    | 'COMMERCE_GRPC_BIND'
    | 'BFF_COMMERCE_GRPC_TARGET'
    | 'COMMERCE_REGISTRY_GRPC_TARGET'
    | 'COMMERCE_INVENTORY_GRPC_TARGET'
    | 'BFF_INVENTORY_GRPC_TARGET'
    | 'INVENTORY_REGISTRY_GRPC_TARGET',
) {
  const address =
    process.env[name] ??
    (name.includes('REGISTRY')
      ? '127.0.0.1:50052'
      : name.includes('INVENTORY')
        ? '127.0.0.1:50053'
        : name.includes('COMMERCE')
          ? '127.0.0.1:50054'
          : name.includes('SETTLEMENTS')
            ? '127.0.0.1:50055'
            : [
                  'LOGISTICS_GRPC_BIND',
                  'BFF_LOGISTICS_GRPC_TARGET',
                  'TRACKING_LOGISTICS_GRPC_TARGET',
                ].includes(name)
              ? '127.0.0.1:50056'
              : name.includes('TRACKING')
                ? '127.0.0.1:50057'
                : name.includes('DOCUMENTS')
                  ? '127.0.0.1:50058'
                  : name.includes('NOTIFICATIONS') || name === 'NOTICES_GRPC_TARGET'
                    ? '127.0.0.1:50059'
                    : name.includes('REPORTING')
                      ? '127.0.0.1:50060'
                      : '127.0.0.1:50051');
  const match = /^(?:[a-z0-9.-]+|\[[0-9a-f:]+\]):([0-9]+)$/i.exec(address);
  const port = Number(match?.[1]);
  if (!match || port < 1 || port > 65_535) {
    throw new Error(`${name} must be a host and TCP port`);
  }
  return address;
}
