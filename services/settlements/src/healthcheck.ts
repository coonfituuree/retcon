import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { settlementsGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type SettlementsConstructor = new (
  address: string,
  credentials: ChannelCredentials,
) => HealthClient;
const definition = loadPackageDefinition(loadSync(settlementsGrpc.protoPath));
const service = definition as unknown as {
  retcon: { settlements: { v1: { SettlementsService: SettlementsConstructor } } };
};
const client = new service.retcon.settlements.v1.SettlementsService(
  '127.0.0.1:50055',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
