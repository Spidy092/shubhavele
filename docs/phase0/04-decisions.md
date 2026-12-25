# 04 · Decision record and change map

[Decision register](registers/decisions.csv) retains D01–D23. [Earlier policy](registers/legacy-policy.csv) preserves P01–P12 verbatim as historical inputs. Record any resolution in decisions-log.csv with a named authority, date, exact conditions and affected tests. A requirement may reference a decision without resolving it.

| Topic | Implementation boundary | Decision required before shipping |
|---|---|---|
| P01, P06, P07 / D05 | Permanent means stable route in this design. No lifetime availability promise. Support separate grant, activation and expiry states. | Duration, refund, grace, chargeback and removal consequences |
| P02, P03 / D17 | Baseline account slots 1–3, expiry 3,600,000 ms. Three viewers and three credits are separate dimensions. Applicant rules are enforced by application code and SQL. | Member scope, owner inclusion, pending, replenishment, overrides and two-hour option |
| P04, P05 / D16 | Local personal edits before verification are a target. Current /app/ requires verified identity. Durable storage, sharing and purchase require verified context. | Cross-device claim recovery and real Google and Resend credentials |
| P08, P10 / D04, D22 | Studio invoices client. Platform sells to purchaser. Paid infrastructure is permitted for justified bookings. Do not infer free-only use from earlier notes. | Prices, taxes, seller, plan allocation, overage authority and refunds |
| P09, P11 / D10, D21 | Private by default. Use synthetic inputs. Separate event authorization, biometric clearance, participant eligibility and release. | Subject permissions, processors, residency, retention, rights, deletion and evaluation standards |
| P12 / D09, D23 | Capture failure, disputed release, payment incident and access loss need separate support paths. | Operating hours, contacts, recovery targets, support terms |
| D06 | Optional premium customer domains managed by Super Admin. | Verify entitlement, DNS, TLS and fallback before routing. |
| D07, D14 | Per-invitation owner opt-in for RSVP and guest management. Default off. Keep ticket information separate. | Verify privacy and server enforcement. Ticket checkout and campaigns need separate approval. |
| D16, D19 | Personal signup cannot grant studio authority. A trial application can request review. Staff-provisioned workspace remains controlling. | Self-service sandbox, trial limits, purchase requirement and activation workflow |

## Architecture decisions

**ADR-01 · Retain two databases for the development baseline.** The studio migrations explicitly prohibit use against the invitation store. A shared identity adapter links subjects. No distributed SQL transaction is presumed. Revisit after tenant tests with exported mappings and rollback rehearsal.

**ADR-02 · Keep existing rendering while migrating per design.** A versioned manifest must justify each enabled editor control. Preserve purchased versions and isolate the 28-design pilot. Switch only a reviewed template after visual evidence, then keep a reversible renderer mapping.

**ADR-03 · Preserve three processor choices and independent sources.** Full cloud needs a compatible camera and gateway. Hybrid needs completed synchronization and an independently available query processor. Paid fallback requires rights, spend approval and an operator-visible transition. No launch default is set.

**ADR-04 · Cloudflare first and R2 primary.** Preserve Astro and existing Worker boundaries. AWS remains conditional. No immediate switch to Express, React, Terraform, S3 or a different database is authorized by the target architecture alone.
