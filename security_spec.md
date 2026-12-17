# Security Specification: e-TDPIK Dislautkan Kepri

## 1. Data Invariants
1. **Public Registration Isolation**: Any public applicant may submit a new document into `/registrations/{regId}` only with `status == 'MENUNGGU_VERIFIKASI'`, strict field allowlists (`hasAll` + `hasOnly`), bounded string lengths, and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
2. **PII Protection**: Public users cannot `get`, `list`, `update`, or `delete` documents in `/registrations/{regId}`. Only verified Admin (`etdpikdkp@gmail.com` with `email_verified == true` or registered `/admins/{uid}`) can read, list, update, or delete registrations.
3. **QR Verification Integrity**: Public users can `get` a single `/issued_certificates/{certId}` document by exact `certId` (matching `isValidId(certId)`) when scanning a certificate QR code, but `list` is strictly restricted to Admin to prevent bulk scraping. Only Admin can create, update, or revoke certificates.
4. **Admin Settings Lock**: `/app_settings/{settingId}` and `/admins/{uid}` are strictly inaccessible to non-admin users.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Create**: Unauthenticated user submits `/registrations/REG-1` with `status: 'TERBIT'` instead of `'MENUNGGU_VERIFIKASI'`.
2. **Ghost / Shadow Field Injection**: Applicant submits `/registrations/REG-2` with extra field `isVerified: true` or `nomorTdpik: '500.5.3/FAKE'`.
3. **Oversized Document ID Poisoning**: Applicant targets `/registrations/<150-char-invalid-id!@#>` violating `isValidId()`.
4. **Timestamp Forgery on Create**: Applicant submits `/registrations/REG-3` with backdated `createdAt` not equal to `request.time`.
5. **Public PII List Scraping**: Non-admin authenticated user attempts `list` on `/registrations`.
6. **Public PII Single Read**: Non-admin authenticated user attempts `get` on `/registrations/REG-1`.
7. **Unverified Admin Email Spoof**: User with `email: 'etdpikdkp@gmail.com'` and `email_verified: false` attempts to list `/registrations`.
8. **Unauthorized Certificate Issuance**: Non-admin user attempts `create` on `/issued_certificates/CERT-1`.
9. **Unauthorized Certificate Revocation**: Non-admin user attempts `update` on `/issued_certificates/CERT-1` to change `statusSertifikat: 'DICABUT'`.
10. **Bulk Certificate Scraping**: Non-admin user attempts `list` on `/issued_certificates`.
11. **Settings Tampering**: Non-admin user attempts `write` on `/app_settings/workspace`.
12. **Self-Admin Promotion**: Non-admin user attempts `create` on `/admins/<uid>` with `role: 'ADMIN'`.
