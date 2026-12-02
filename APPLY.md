# Apply guide (3 new flows)

1. Unzip over your project root (same folder paths; it overwrites 8 existing files, adds 10 new ones).
   Back up first or commit: the 8 existing files are
   app/_layout.tsx, app/(tabs)/_layout.tsx, app/auth/{email,otp,whatsapp-otp,callback,scan-qr,get-started}.tsx
2. Run supabase/help_app_connection_gate.sql once in the Supabase SQL editor (needed for "connect via email").
3. npx expo start -c   (regenerates typed routes for the new screens)

New files: app/auth/{role-intro,profile-setup,guardian-qr-intro,guardian-qr,connect-guardian}.tsx,
lib/{authGate,guardianLink}.ts, styles/onboarding.ts, components/onboarding/OnboardingButton.tsx
