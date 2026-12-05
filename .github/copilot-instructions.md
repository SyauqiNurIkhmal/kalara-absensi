# Kalara Padel Club - Sistem Absensi Digital

## Stack & Database (Strict)

- Next.js (App Router), TypeScript, Tailwind CSS, Supabase (`@supabase/ssr`, `@supabase/supabase-js`).
- Libs: `lucide-react`, `qrcode.react`, `html5-qrcode`, `xlsx`.
- Tables:
  - `club_settings`: `id`, `club_name`, `latitude`, `longitude`, `radius_meters`, `qr_interval_seconds`, `late_tolerance_minutes`
  - `shifts`: `id`, `name`, `start_time`, `end_time`
  - `profiles`: `id`, `full_name`, `role` (`'manager'|'admin'|'kiosk'|'staff'`), `division`, `default_shift_id`, `bound_device_id`, `is_active`
  - `attendances`: `id`, `user_id`, `shift_id`, `attendance_date`, `check_in_at`, `check_out_at`, `status` (`'on_time'|'late'|'excused'|'absent'`), `late_minutes`, `check_in_distance_m`, `is_manual_entry`, `notes`

## Anti-AI Slop Design System

- Palette: Obsidian Black `#111315` (text and primary actions), Warm Ivory `#FAF9F6` (canvas), Deep Court Green `#1B4332` (active/positive status accents), and white cards with `stone-200` borders.
- Typography: Tabular numbers (`tabular-nums`) for all clocks, timers, distances, and attendance times. Clear hierarchy without oversized hero text.
- Layout & Surfaces: Crisp flat borders (`border border-stone-200`, `rounded-xl`) over heavy drop shadows. High-density, scannable utility layout—no decorative blobs, gradients, glassmorphism, or marketing fluff.
- UX Copy: Bahasa Indonesia natural & ringkas. No generic AI filler ("Selamat datang di sistem..."), no emoji clutter.
- Device Targets: `/staff` strict mobile-first (`max-w-md mx-auto`, large thumb-friendly tap targets `min-h-12`); `/kiosk` high-contrast full-viewport display.

## AI Behavior & Token Economy (Strict)

- Output complete, clean TypeScript directly without `// ...` placeholders, inline tutorial comments, or conversational filler.
- Only read and modify files explicitly mentioned or directly required for the current task—never scan the entire workspace unnecessarily.
- Do not overwrite or break existing working features from previous phases.
- Always validate timestamps against server time (`new Date()`), never browser clock.
