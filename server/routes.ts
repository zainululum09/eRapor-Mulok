import { Router } from 'express';
import { ensureDirectories } from './pdf.js';
import { registerCoreRoutes } from './modules/coreRoutes.js';
import { registerAdminRoutes } from './modules/adminRoutes.js';
import { registerAcademicRoutes } from './modules/academicRoutes.js';
import { registerEkskulRoutes } from './modules/ekskulRoutes.js';
import { registerGradesHomeroomRoutes } from './modules/gradesHomeroomRoutes.js';
import { registerPdfRoutes } from './modules/pdfRoutes.js';
import { registerTranskripRoutes } from './modules/transkripRoutes.js';
import { registerHomeroomLegerRoutes } from './modules/homeroomLegerRoutes.js';

ensureDirectories();

export function createApiRouter(): Router {
  const router = Router();

  registerCoreRoutes(router);
  registerAdminRoutes(router);
  registerAcademicRoutes(router);
  registerEkskulRoutes(router);
  registerGradesHomeroomRoutes(router);
  registerPdfRoutes(router);
  registerTranskripRoutes(router);
  registerHomeroomLegerRoutes(router);

  return router;
}
