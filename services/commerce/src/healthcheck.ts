import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { commerceGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type CommerceConstructor = new (address: string, credentials: ChannelCredentials) => HealthClient;
const definition = loadPackageDefinition(loadSync(commerceGrpc.protoPath));
const service = definition as unknown as {
  retcon: { commerce: { v1: { CommerceService: CommerceConstructor } } };
};
const client = new service.retcon.commerce.v1.CommerceService(
  '127.0.0.1:50054',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
