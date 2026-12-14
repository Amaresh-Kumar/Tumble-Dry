# Tumble Dry Enterprise — User & Administrator Guide

## 1. First-Time Sign-In & Flagship Store Bootstrap
1. Open the web console. On a fresh database, the **Claim Super Admin** screen prompts you to choose your own administrator name, username (or email), and password (min 8 characters). No personal third-party account is required.
2. Once signed in, use **Employees -> Add Account** to create username/email and password credentials for **Admin** or **Customer** users. End users can also self-register directly from the **Customer Sign Up** tab on the login screen.
3. Click **Initialize Enterprise Workspace** (available to Super Admin / Admin) to populate the Doddathoguru flagship branch (`Shop No 251/5&6, 1st Floor, Govindaraj Building, Bettadasanapura Main Rd, opp. Icon School Of Excellence, Doddathoguru, 560100`, Phone `080 4804 8147`, Hours `Mon, Wed–Sun: 10:00 AM – 8:00 PM`), all 11 service categories, sample orders, production batches, logistics stops, inventory, and GST invoices.

## 2. Role Dashboards & Workflows
- **Super Admin**: Full access across all 15 modules, including exclusive control over the **Employees** directory (creating/editing accounts, roles, branch assignments, attendance, and active status), system & GST configuration (`Settings`), audit logs, and deletions.
- **Admin**: Operational store administration across Orders, Customers, Services, Production & QC, Pickup & Delivery, Inventory, Billing, Expenses, Analytics, Notifications, Branches, and Integrations.
- **Customer**: Self-service Customer Portal scoped strictly to the signed-in customer's own laundry bookings (`Orders`), `Services and Pricing`, `Branches`, and order status `Notifications`.

## 3. Role Preview Mode & Mobile Companion
- Super Admins and Admins can preview the Customer Portal (and Super Admins can preview Admin) from the header **Role Preview** selector without altering database permissions.
- Click **Mobile Staff App** in the header (Super Admin / Admin) to launch the touch-optimized Plant QR Scanner & Delivery POD view inside the browser, or build the standalone React Native Expo app in `/mobile/`.
