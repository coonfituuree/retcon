import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { logisticsGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type LogisticsConstructor = new (address: string, credentials: ChannelCredentials) => HealthClient;
const definition = loadPackageDefinition(loadSync(logisticsGrpc.protoPath));
const service = definition as unknown as {
  retcon: { logistics: { v1: { LogisticsService: LogisticsConstructor } } };
};
const client = new service.retcon.logistics.v1.LogisticsService(
  '127.0.0.1:50056',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
