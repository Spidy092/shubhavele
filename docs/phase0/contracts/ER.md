# Physical relationships at pinned revisions

## Application database

```mermaid
erDiagram
    USER ||--o{ ACCOUNT : "userId"
    PAYMENT_ORDERS ||--o{ ENTITLEMENTS : "order_id"
    INVITATIONS ||--o{ ENTITLEMENTS : "invitation_id"
    INVITATIONS ||--o{ MEDIA : "invitation_id"
    PAYMENT_ORDERS ||--o{ PAYMENT_CAPTURES : "order_id"
    REVISIONS ||--o{ PAYMENT_ORDERS : "revision_id"
    INVITATIONS ||--o{ PAYMENT_ORDERS : "invitation_id"
    REVISIONS ||--o{ PREVIEW_GRANTS : "revision_id"
    INVITATIONS ||--o{ PREVIEW_GRANTS : "invitation_id"
    REVISIONS ||--o{ PUBLICATION_JOBS : "revision_id"
    INVITATIONS ||--o{ PUBLICATION_JOBS : "invitation_id"
    INVITATIONS ||--o{ PUBLICATION_LIVE : "invitation_id"
    INVITATIONS ||--o{ REVISIONS : "invitation_id"
    USER ||--o{ SESSION : "userId"
```

Only declared foreign keys are drawn. Edge notation shows traversal, not exact cardinality. For composite keys, optional references, uniqueness, CHECK clauses and omitted independent tables see the CSVs and migrations.

## Photography database

```mermaid
erDiagram
    PHOTO_STUDIOS ||--o{ PHOTO_CLIENTS : "studio_id"
    PHOTO_REVIEW_GRANTS ||--o{ PHOTO_COUPLE_FINAL : "studio_id"
    PHOTO_PROJECTS ||--o{ PHOTO_GALLERIES : "studio_id"
    PHOTO_STUDIO_MEMBERSHIPS ||--o{ PHOTO_GALLERY_APPROVALS : "studio_id"
    PHOTO_GALLERY_REVISIONS ||--o{ PHOTO_GALLERY_APPROVALS : "studio_id"
    PHOTO_STUDIO_MEMBERSHIPS ||--o{ PHOTO_GALLERY_REVISIONS : "studio_id"
    PHOTO_GALLERIES ||--o{ PHOTO_GALLERY_REVISIONS : "studio_id"
    PHOTO_CLIENTS ||--o{ PHOTO_PROJECTS : "studio_id"
    PHOTO_GALLERIES ||--o{ PHOTO_PROOFS : "studio_id"
    PHOTO_STUDIO_MEMBERSHIPS ||--o{ PHOTO_REVIEW_GRANTS : "studio_id"
    PHOTO_GALLERY_REVISIONS ||--o{ PHOTO_REVIEW_GRANTS : "studio_id"
    PHOTO_STUDIOS ||--o{ PHOTO_STUDIO_MEMBERSHIPS : "studio_id"
```

Only declared foreign keys are drawn. Edge notation shows traversal, not exact cardinality. For composite keys, optional references, uniqueness, CHECK clauses and omitted independent tables see the CSVs and migrations.
