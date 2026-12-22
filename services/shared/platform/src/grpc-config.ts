export function readWorkspaceRpcKey() {
  return readRpcKey('WORKSPACE_RPC_SECRET');
}

export function readRpcKey(
  name:
    | 'WORKSPACE_RPC_SECRET'
    | 'REGISTRY_RPC_SECRET'
    | 'INVENTORY_RPC_SECRET'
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
    | 'BFF_INVENTORY_GRPC_TARGET'
    | 'INVENTORY_REGISTRY_GRPC_TARGET',
) {
  const address =
    process.env[name] ??
    (name.includes('REGISTRY')
      ? '127.0.0.1:50052'
      : name.includes('INVENTORY')
        ? '127.0.0.1:50053'
        : '127.0.0.1:50051');
  const match = /^(?:[a-z0-9.-]+|\[[0-9a-f:]+\]):([0-9]+)$/i.exec(address);
  const port = Number(match?.[1]);
  if (!match || port < 1 || port > 65_535) {
    throw new Error(`${name} must be a host and TCP port`);
  }
  return address;
}
