/** Module boundary rules (T004, R-23, Constitution VIII). */
module.exports = {
  forbidden: [
    {
      name: "module-public-interface-only",
      comment: "A module may only import another module through its public index.ts.",
      severity: "error",
      from: { path: "^apps/api/src/modules/([^/]+)/" },
      to: {
        path: "^apps/api/src/modules/([^/]+)/(?!index\\.ts$).+",
        pathNot: "^apps/api/src/modules/$1/",
      },
    },
    {
      name: "no-vendor-sdk-in-domain",
      comment: "Domain/application code must not import provider SDKs directly; use infra adapters.",
      severity: "error",
      from: { path: "^apps/api/src/modules/[^/]+/(domain|application)/" },
      to: { path: "node_modules/(@aws-sdk|nodemailer|pg-boss|pg)/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      // Runtime cycles only: `import type` edges are erased at compile time (shared/deps.ts composes module types).
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "apps/api/tsconfig.json" },
    tsPreCompilationDeps: true,
  },
};
