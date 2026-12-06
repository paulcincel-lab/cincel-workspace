import "server-only";

import { createDriveAdmin, DRIVE_SCOPE, type DriveAdmin } from "@/lib/google/drive-admin";
import { getServiceAccountTokenSource } from "@/lib/google/service-account";

import { createClienteDocsLister } from "./documentos";

/** App side of Documentos del cliente (#1274): the service-account Drive client, like the portal. */

let serviceAccountDrive: DriveAdmin | null | undefined;

function getServiceAccountDrive(): DriveAdmin | null {
  if (serviceAccountDrive === undefined) {
    const getAccessToken = getServiceAccountTokenSource([DRIVE_SCOPE]);
    serviceAccountDrive = getAccessToken ? createDriveAdmin({ getAccessToken }) : null;
  }
  return serviceAccountDrive;
}

export const clienteDocsLister = createClienteDocsLister({ getDrive: getServiceAccountDrive });
