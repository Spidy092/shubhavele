# Agent 4 release status

24 December 2026. The owner selected direct production deployment on shubhavele.life.

| Source | Revision | Commits outside shared integration |
|---|---|---:|
| Customer | cc12d8a63444600c0304a3fece9fb9cecce6d3d6 | 2 |
| Studio | 4dc2e64209f6748db9c62fe05e3b930bf8659fca | 5 |
| Quality | 83e9db7ce54b0df8b2ff573337a03033515da2b7 | 0 |
| Shared integration | 0077e83eb4755e32501297bab9a292a3c6fe0c0a | 0 |
| Main | 2466b28ea6c16e9d833b86e7b0bbd6a697c120f1 | 0 |

Main is 67 commits behind shared integration. Customer and Studio merged locally without conflicts to code candidate 61f5f355539918d327c2769890bab974b469ac0f. The candidate includes the Quality branch by ancestry.

Cloudflare shows the apex and historical live alias routed to the existing application Worker for API and preview paths, and to the independent delivery Worker for invitation paths. The exact apex authentication capability route points to the live application Worker. The public capability endpoint reports Google and password sign-in disabled. The proposed admin, Studio and API hostnames returned NXDOMAIN in public DNS. Preserve the existing routes and invitation links.

The Phase 0 quick lane passed, including synthetic SQLite restore checks. Astro check reported zero errors and warnings, the production-mode static build generated 42 pages, and the customer and Studio suites passed 114 and 96 tests respectively. Production recovery remains a separate gate. Before rollout, verify hosted identity and operator MFA, isolated Studio and application databases, private R2 visibility, migration compatibility, backups and restoration, and independent Agent 3 regression for the exact candidate. Payments and real biometric processing stay disabled. Production was not changed.
