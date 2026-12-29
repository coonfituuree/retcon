import {
  createConfiguration,
  readGrpcAddress,
  readWorkspaceRpcKey,
  readRpcKey,
} from '@retcon/platform';
import { authFeaturesConfig } from './auth-features.config';
import { SERVICE_NAME } from '../shared/constants/service.constants';

export default function configuration() {
  const workspaceRpc = process.env.WORKSPACE_RPC_SECRET
    ? {
        bind: readGrpcAddress('AUTH_GRPC_BIND'),
        key: readWorkspaceRpcKey(),
        logisticsKey:
          process.env.LOGISTICS_AUTH_RPC_SECRET === undefined
            ? null
            : readRpcKey('LOGISTICS_AUTH_RPC_SECRET'),
      }
    : null;
  return { ...createConfiguration(SERVICE_NAME), authFeatures: authFeaturesConfig(), workspaceRpc };
}
