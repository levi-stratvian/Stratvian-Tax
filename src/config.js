'use strict';
/* All settings come from environment variables, set on the Cloud Run service.
   Secrets (CSRF_SECRET, ANTHROPIC_API_KEY) are mounted from Secret Manager with
   `gcloud run deploy --set-secrets`, so they never sit in the code or the repo. */
const env = process.env;

/** "a@x.com; b@x.com" -> ['a@x.com', 'b@x.com']. Commas are accepted too, for local runs. */
function groupList(value) {
  return [...new Set(String(value || '').split(/[\s,;]+/).map(g => g.trim().toLowerCase()).filter(Boolean))];
}

const config = {
  port: Number(env.PORT) || 8080,

  // 'iap' in production. 'dev' only for running on your own computer; refused on Cloud Run.
  authMode: env.AUTH_MODE || 'iap',
  // The IAP audience string. Cloud Run with IAP turned on directly:
  //   /projects/PROJECT_NUMBER/locations/REGION/services/SERVICE_NAME
  // Behind a load balancer: /projects/PROJECT_NUMBER/global/backendServices/BACKEND_SERVICE_ID
  iapAudience: env.IAP_AUDIENCE || '',
  allowedDomain: (env.ALLOWED_DOMAIN || 'stratvian.com').toLowerCase(),

  // Google Groups that grant planner roles and return-group access. Direct members only.
  // Each setting can list several groups, separated by semicolons (or spaces), for example
  //   GROUP_PREPARERS=tax-strategy@stratvian.com;tax-compliance@stratvian.com
  // Semicolons, not commas, because gcloud --set-env-vars uses commas between settings.
  groups: {
    Owner: groupList(env.GROUP_OWNERS),
    Admin: groupList(env.GROUP_ADMINS),
    Preparer: groupList(env.GROUP_PREPARERS),
    Viewer: groupList(env.GROUP_VIEWERS),
    stratvian: groupList(env.GROUP_STRATVIAN_RETURNS),
    employee: groupList(env.GROUP_EMPLOYEE_RETURNS),
  },
  groupCacheSeconds: Number(env.GROUP_CACHE_SECONDS) || 300,

  csrfSecret: env.CSRF_SECRET || '',

  anthropicKey: env.ANTHROPIC_API_KEY || '',
  anthropicModel: env.ANTHROPIC_MODEL || 'claude-opus-5-5',
  scanPerHour: Number(env.SCAN_PER_HOUR) || 30,

  firestoreDatabase: env.FIRESTORE_DATABASE || '(default)',
  firmName: env.FIRM_NAME || 'Stratvian',

  // Dev mode only (AUTH_MODE=dev on your own computer).
  dev: {
    email: (env.DEV_USER_EMAIL || '').toLowerCase(),
    role: env.DEV_ROLE || 'Owner',
    returnGroups: (env.DEV_RETURN_GROUPS || 'general,stratvian,employee').split(',').map(s => s.trim()).filter(Boolean),
  },

  onCloudRun: !!env.K_SERVICE,
  buildId: env.K_REVISION || String(Date.now()),
};

function assertConfig() {
  const problems = [];
  if (config.authMode === 'dev') {
    if (config.onCloudRun) problems.push('AUTH_MODE=dev is not allowed on Cloud Run.');
    if (!config.dev.email) problems.push('AUTH_MODE=dev needs DEV_USER_EMAIL.');
  } else if (config.authMode === 'iap') {
    if (!config.iapAudience) problems.push('IAP_AUDIENCE is not set.');
    // Admin and Viewer are optional: a firm can run with no one in those roles.
    ['Owner', 'Preparer', 'stratvian', 'employee'].forEach(k => {
      if (!config.groups[k].length) problems.push('The Google Group for ' + k + ' is not set.');
    });
    Object.keys(config.groups).forEach(k => {
      config.groups[k].forEach(g => {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g)) problems.push('"' + g + '" (for ' + k + ') is not a group email address.');
      });
    });
  } else {
    problems.push('AUTH_MODE must be iap or dev.');
  }
  if (!config.csrfSecret || config.csrfSecret.length < 32) problems.push('CSRF_SECRET must be at least 32 characters.');
  if (problems.length) {
    throw new Error('Configuration problems:\n - ' + problems.join('\n - '));
  }
}

module.exports = { config, assertConfig, groupList };
