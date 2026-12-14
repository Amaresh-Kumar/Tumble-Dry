# Tumble Dry Enterprise — System Architecture

## 1. Modular Monolith Overview
Tumble Dry is structured as a modular monolith with cleanly separated business domains so operational modules can scale or extract independently:

- **Web Administration Console (`/src`)**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + `@vis.gl/react-google-maps`.
- **Real-Time & Integration Server (`/server.ts`)**: Node.js 22 + Express + `ws` WebSocket server (`/ws`) serving the SPA and handling authenticated real-time event fan-out, Razorpay HMAC verification, CSV export sanitization, and the Customer App Integration Adapter (`/api/v1/integration/*`).
- **Operational Mobile App (`/mobile`)**: React Native + Expo TypeScript app (`expo-camera`, `expo-location`, `expo-image-picker`, `expo-notifications`, `AsyncStorage` offline queue).
- **Persistence & Identity**: Local SQLite persistence (`node:sqlite` in `/server/db.ts`) and custom server-side authentication (`crypto.scryptSync` password hashing + HMAC-SHA256 Bearer tokens held strictly in JS memory, `/server/auth.ts`) with first-run Super Admin claim and optional `ADMIN_PASSCODE` override.

## 2. Business Domains
1. **Orders & 17-Stage Lifecycle**: Creation, garment itemization, weight/count, QR tagging, immutable `/orders/{orderId}/history` audit trail, and exception states (`On Hold`, `Delayed`, `Cancelled`, `Reprocessing Required`, `Refund Requested`).
2. **Services & Dynamic Pricing**: 11 laundry & dry-cleaning service categories with `per_kg`, `per_garment`, and `per_piece` rates, Express / Same-Day VIP surcharges, discounts, and 18% GST split (9% CGST + 9% SGST).
3. **Production & Quality Control**: Washer/dryer/steam-press allocation, detergent ml tracking, QC inspection pass/reject gates, and automatic reprocessing loops.
4. **Pickup & Delivery Logistics**: Google Maps `AdvancedMarker` + Places API + Routes API (`computeRoutes`), time-slot dispatching, OTP verification, and proof-of-delivery capture.
5. **Finance, Billing & Expenses**: GST invoices, split payments (`UPI`, `Cash`, `Card`, `Online Gateway`, `Bank Transfer`), refunds, and branch operating expenses.
6. **Inventory & Procurement**: Chemical, packaging, and consumable stock thresholds with Purchase Order creation and receipt reconciliation.
7. **RBAC & Governance**: 3 login roles (`Super Admin`, `Admin`, and `Customer`), enforcing server-side workspace isolation for Customers and immutable `auditLogs` for Super Admin governance.
