import { credentials, loadPackageDefinition } from '@grpc/grpc-js';
import type { Client, ChannelCredentials, CallOptions } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { inventoryGrpc } from '@retcon/contracts';

interface HealthClient extends Client {
  check(
    input: object,
    options: CallOptions,
    callback: (error: Error | null, reply?: { ready: boolean }) => void,
  ): void;
}
type InventoryConstructor = new (address: string, credentials: ChannelCredentials) => HealthClient;
const definition = loadPackageDefinition(loadSync(inventoryGrpc.protoPath));
const service = definition as unknown as {
  retcon: { inventory: { v1: { InventoryService: InventoryConstructor } } };
};
const client = new service.retcon.inventory.v1.InventoryService(
  '127.0.0.1:50053',
  credentials.createInsecure(),
);
client.check({}, { deadline: Date.now() + 3000 }, (error, reply) => {
  if (error || !reply?.ready) process.exitCode = 1;
  client.close();
});
