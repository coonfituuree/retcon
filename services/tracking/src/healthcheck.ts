import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { trackingGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type TrackingConstructor = new (address: string, credentials: ChannelCredentials) => HealthClient;
const definition = loadPackageDefinition(loadSync(trackingGrpc.protoPath));
const service = definition as unknown as {
  retcon: { tracking: { v1: { TrackingService: TrackingConstructor } } };
};
const client = new service.retcon.tracking.v1.TrackingService(
  '127.0.0.1:50057',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
