import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { notificationsGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type NotificationsConstructor = new (
  address: string,
  credentials: ChannelCredentials,
) => HealthClient;
const definition = loadPackageDefinition(loadSync(notificationsGrpc.protoPath));
const service = definition as unknown as {
  retcon: { notifications: { v1: { NotificationsService: NotificationsConstructor } } };
};
const client = new service.retcon.notifications.v1.NotificationsService(
  '127.0.0.1:50059',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
