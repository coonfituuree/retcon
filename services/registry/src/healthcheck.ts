import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { registryGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type RegistryConstructor = new (address: string, credentials: ChannelCredentials) => HealthClient;
const definition = loadPackageDefinition(loadSync(registryGrpc.protoPath));
const service = definition as unknown as {
  retcon: { registry: { v1: { RegistryService: RegistryConstructor } } };
};
const client = new service.retcon.registry.v1.RegistryService(
  '127.0.0.1:50052',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
