# KIET Records Portal

Registrar Secretariat, Karachi Institute of Economics & Technology.

Digital records room: file register with reference numbers and QR verification, policies and manuals, committees and meetings, accreditation journal, events, and linkages/MoUs.

- Front end: React + Vite + TypeScript, deployed to GitHub Pages
- Backend: Supabase project `kiet-records-portal` (row-level security; access by allowlist in `app_users`)
- Documents themselves stay on Google Drive; the portal stores references and links only

Public verification page: `#/verify?ref=<reference number>`
